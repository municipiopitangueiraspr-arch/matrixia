import { createClient } from "@supabase/supabase-js";
const url = "https://brxwdbksdcqadogjlzsj.supabase.co";
const key = import.meta.env.VITE_PU_PUBLISHABLE_KEY as string;
export const client = key?.startsWith("sb_publishable_")
  ? createClient(url, key, {
      auth: {
        persistSession: false,
        detectSessionInUrl: false,
        autoRefreshToken: true,
      },
    })
  : null;
async function request(
  path: string,
  body: unknown,
  file?: File,
  expectedActor?: string,
) {
  const session = (await client?.auth.getSession())?.data.session;
  if (expectedActor && session?.user.id !== expectedActor)
    throw Error("A sessão mudou. Entre novamente.");
  const token = session?.access_token;
  if (!token) throw Error("Entre novamente.");
  const headers: Record<string, string> = {
    Authorization: "Bearer " + token,
    apikey: key,
  };
  let payload: string | FormData;
  if (file) {
    payload = new FormData();
    payload.set("version", String((body as { version?: unknown }).version));
    payload.set("file", file);
  } else {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetch(url + path, {
    method: "POST",
    headers,
    body: payload,
    cache: "no-store",
    redirect: "error",
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.error || "Serviço indisponível."), {
      status: response.status,
    });
  const current = (await client?.auth.getSession())?.data.session;
  if (!current || current.user.id !== session.user.id)
    throw Error("A sessão mudou. Entre novamente.");
  return result;
}
export async function api(
  op: string,
  fields: Record<string, unknown> = {},
  file?: File,
  expectedActor?: string,
) {
  const path=["mia_chat_status","mia_chat_start","mia_chat_poll","mia_chat_cancel"].includes(op)?"/functions/v1/pu-mia-chat":"/functions/v1/pu-governanca";
  return request(path, { ...fields, op }, file, expectedActor);
}
export async function privateJourneyApi(
  op: string,
  input: Record<string, unknown> = {},
  expectedActor?: string,
) {
  return request(
    "/functions/v1/pu-jornadas-private",
    { op, input },
    undefined,
    expectedActor,
  );
}
export async function privateRecipientLookup(
  input: {
    offer_id: string;
    resource_id: string;
    login: string;
    purpose?: "history";
  },
  expectedActor?: string,
) {
  return request(
    "/functions/v1/pu-jornadas-lookup",
    input,
    undefined,
    expectedActor,
  );
}
export async function privateHistory(
  input: { scope: "admin" | "secretary"; before: string | null; limit: number },
  expectedActor?: string,
) {
  return request(
    "/functions/v1/pu-jornadas-history",
    input,
    undefined,
    expectedActor,
  );
}
