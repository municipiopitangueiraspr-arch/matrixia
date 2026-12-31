import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import postgres from "npm:postgres@3.4.7";
import { createGovernanceHandler } from "./handler.ts";
import type { DB } from "./service.ts";
const env = (key: string) => {
  const v = Deno.env.get(key);
  if (!v) throw Error("Configuração ausente");
  return v;
};
const origin = "https://municipiopitangueiraspr-arch.github.io",
  url = env("SUPABASE_URL");
if (url !== "https://brxwdbksdcqadogjlzsj.supabase.co")
  throw Error("Projeto não configurado.");
const adminProvider=()=>createClient(url,env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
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
Deno.serve(createGovernanceHandler({origin,normal,adminProvider,transaction}));
