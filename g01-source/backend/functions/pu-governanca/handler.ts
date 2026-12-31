import { resetProviderPassword } from "./reset-provider.ts";
import { ensureEnrollmentIdentity } from "./enrollment-provider.ts";
import {
  actor,
  changed,
  beginReset,
  lockReset,
  finishReset,
  lockFirstChange,
  execute,
  finalize,
  resume,
  enrollmentReceipt,
  password,
  PublicError,
  reserve,
  type DB,
} from "./service.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";
type Dependencies={
 origin:string;
 normal:()=>Pick<SupabaseClient,"auth">;
 adminProvider:()=>Pick<SupabaseClient,"auth">;
 transaction:<T>(fn:(q:DB)=>Promise<T>)=>Promise<T>;
};
export function createGovernanceHandler({origin,normal,adminProvider,transaction}:Dependencies){
 return async (req:Request)=>{
  const headers = {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "content-type, authorization, apikey",
    "access-control-allow-methods": "POST, OPTIONS",
    "cache-control": "no-store",
    vary: "Origin",
  };
  const reply = (status: number, data: unknown) =>
    Response.json(data, { status, headers });
  if (req.headers.get("origin") !== origin)
    return reply(403, { error: "Origem indisponível." });
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "Método inválido." });
  try {
    const token = req.headers
      .get("authorization")
      ?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401, { error: "Entre novamente." });
    const auth = normal(),
      {
        data: { user },
        error,
      } = await auth.auth.getUser(token);
    if (
      error ||
      !user ||
      user.is_anonymous !== false ||
      user.role !== "authenticated"
    )
      return reply(401, { error: "Não foi possível confirmar a sessão." });
    const id = user.id;
    if (Number(req.headers.get("content-length")) > 11000000)
      return reply(413, { error: "Arquivo grande demais." });
    if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
      if (!(await transaction((q) => actor(q, id))).admin)
        return reply(403, { error: "Operação não permitida." });
      const form = await req.formData(),
        file = form.get("file");
      if (!(file instanceof File) || file.size > 10485760)
        return reply(400, { error: "Escolha um DXF de até 10 MiB." });
      const bytes = new Uint8Array(await file.arrayBuffer());
      return reply(
        200,
        await transaction((q) =>
          execute(
            q,
            id,
            "import",
            { version: form.get("version"), filename: file.name },
            bytes,
          ),
        ),
      );
    }
    const b = await req.json();
    if (b.op === "change") {
      if(!user.email||typeof b.current!=="string"||!b.current||b.current===b.next)
        throw new PublicError("Confira a senha atual e escolha uma senha diferente.");
      const next=password(b.next);
      try{
        const receipt=await transaction(async q=>{
          // Serialize the first-access provider change with administrative reset.
          await lockFirstChange(q,id);
          const check=await auth.auth.signInWithPassword({email:user.email!,password:b.current});
          if(check.error||check.data.user?.id!==id)throw new PublicError("Não foi possível confirmar a senha atual.");
          const result=await auth.auth.updateUser({password:next});
          if(result.error||result.data.user?.id!==id)throw new PublicError("O provedor não confirmou a alteração. Confira os requisitos da senha.");
          return changed(q,id);
        });
        return reply(200,receipt);
      }finally{await auth.auth.signOut({scope:"local"})}
    }
    if(b.op==="account_password_reset"){
      const r=await transaction(q=>beginReset(q,id,b));
      if(r.completed_at)return reply(200,{ok:true,alreadyConfirmed:true});
      const provider=adminProvider();
      const receipt=await transaction(async q=>{
        const state=await lockReset(q,id,r.intent,r.subject);
        if(state.alreadyConfirmed)return {ok:true,alreadyConfirmed:true};
        await resetProviderPassword(provider.auth.admin,r.subject,b.password);
        return finishReset(q,id,r.intent,r.subject);
      });
      return reply(200,receipt);
    }
    if (b.op === "create" || b.op === "resume_enrollment") {
      const r=await transaction(q=>b.op==="create"?reserve(q,id,b):resume(q,id,b));
      if(r.completed_at)return reply(200,await transaction(q=>enrollmentReceipt(q,id,r.intent)));
      const provider=adminProvider();
      const result=await ensureEnrollmentIdentity(provider.auth.admin,r,b.password,b.op==="resume_enrollment");
      if("needsPassword" in result)return reply(200,{needsPassword:true,login:r.login});
      const receipt=await transaction(q=>finalize(q,id,r.intent,result.user));
      return reply(200,{...receipt,providerCreated:result.providerCreated});
    }
    return reply(200, await transaction((q) => execute(q, id, b.op, b)));
  } catch (e) {
    if (e instanceof PublicError) return reply(403, { error: e.message });
    if ((e as { code?: string })?.code === "23505")
      return reply(409, {
        error:
          "Já existe um registro ou uma reserva com esses dados. Atualize a lista.",
      });
    const reference=crypto.randomUUID().slice(0,8).toUpperCase();
    // Allow support to correlate an unexpected failure without logging payloads,
    // names, identifiers, medical facts, secrets or raw exception text.
    console.error(JSON.stringify({event:"governance.request_failure",reference}));
    return reply(503, {
      error: "Não foi possível confirmar. Atualize a lista antes de repetir. (Referência: "+reference+")",
      reference,
    });
  }
 };
}
