import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import postgres from "npm:postgres@3.4.7";
import {
  actor,
  changed,
  execute,
  finalize,
  password,
  PublicError,
  reserve,
  type DB,
} from "./service.ts";
const env = (key: string) => {
  const v = Deno.env.get(key);
  if (!v) throw Error("Configuração ausente");
  return v;
};
const origin = "https://municipiopitangueiraspr-arch.github.io",
  url = env("SUPABASE_URL");
if (url !== "https://brxwdbksdcqadogjlzsj.supabase.co")
  throw Error("Projeto não configurado.");
const normal = () =>
  createClient(url, env("SUPABASE_ANON_KEY"), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
const db = postgres(env("SUPABASE_DB_URL"), {
  prepare: false,
  max: 2,
  idle_timeout: 15,
});
const transaction = async <T>(fn: (q: DB) => Promise<T>) =>
  await db.begin(
    async (tx) =>
      await fn(async (s, a = []) =>
        Array.from(await tx.unsafe(s, a as never[])),
      ),
  );
Deno.serve(async (req) => {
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
      const state = await transaction((q) => actor(q, id));
      if (
        !user.email ||
        state.state !== "change" ||
        typeof b.current !== "string" ||
        !b.current ||
        b.current === b.next
      )
        throw new PublicError(
          "Confira a senha atual e escolha uma senha diferente.",
        );
      const next = password(b.next);
      const check = await auth.auth.signInWithPassword({
        email: user.email,
        password: b.current,
      });
      if (check.error || check.data.user?.id !== id)
        throw new PublicError("Não foi possível confirmar a senha atual.");
      try {
        const result = await auth.auth.updateUser({ password: next });
        if (result.error || result.data.user?.id !== id)
          throw new PublicError(
            "O provedor não confirmou a alteração. Confira os requisitos da senha.",
          );
        return reply(200, await transaction((q) => changed(q, id)));
      } finally {
        await auth.auth.signOut({ scope: "local" });
      }
    }
    if (b.op === "create") {
      const r = await transaction((q) => reserve(q, id, b));
      const provider = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      const result = await provider.auth.admin.createUser({
        email: r.login + "@usuarios.matrixia.invalid",
        password: b.password,
        email_confirm: true,
      });
      if (result.error || !result.data.user)
        throw new PublicError(
          "O provedor não confirmou a criação. O login ficou reservado para conferência.",
        );
      return reply(
        200,
        await transaction((q) => finalize(q, id, b, result.data.user.id)),
      );
    }
    return reply(200, await transaction((q) => execute(q, id, b.op, b)));
  } catch (e) {
    if (e instanceof PublicError) return reply(403, { error: e.message });
    if ((e as { code?: string })?.code === "23505")
      return reply(409, {
        error:
          "Já existe um registro ou uma reserva com esses dados. Atualize a lista.",
      });
    return reply(503, {
      error: "Não foi possível confirmar. Atualize a lista antes de repetir.",
    });
  }
});
