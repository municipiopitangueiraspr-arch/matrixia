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
export async function api(
  op: string,
  fields: Record<string, unknown> = {},
  file?: File,
) {
  const session = (await client?.auth.getSession())?.data.session;
  const token = session?.access_token;
  if (!token) throw Error("Entre novamente.");
  const headers: Record<string, string> = {
    Authorization: "Bearer " + token,
    apikey: key,
  };
  let body: string | FormData;
  if (file) {
    body = new FormData();
    body.set("version", String(fields.version));
    body.set("file", file);
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({ ...fields, op });
  }
  const response = await fetch(url + "/functions/v1/pu-governanca", {
    method: "POST",
    headers,
    body,
    cache: "no-store",
    redirect: "error",
  });
  const result = await response.json();
  if ((await client?.auth.getSession())?.data.session?.user.id !== session.user.id) throw Error("A sessão mudou. Entre novamente.");
  if (!response.ok)
    throw Error(result.error || "Serviço municipal indisponível.");
  return result;
}

