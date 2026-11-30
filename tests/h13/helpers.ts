import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const H13_PROJECT_REF = "qgkjnzcqjhhqdgxmvtew";
export const H13_PROJECT_URL = `https://${H13_PROJECT_REF}.supabase.co`;

export const H13_FIXTURES = {
  municipioA: "da7cb43d-e27b-4448-8476-c9fdc0a2e0aa",
  municipioB: "8deec1bb-bdb0-470a-8f20-a7f7f49c6b92",
  ataA: 168,
  ataB: 169,
  itemA: 1065,
  itemB: 1066,
  usuarioManagerA: 46,
} as const;

export type H13Alias =
  | "admin-a"
  | "manager-a"
  | "requester-a"
  | "reader-a"
  | "manager-b"
  | "linked-no-action"
  | "compras-reader-a"
  | "unbound";

interface PrivateCredential {
  alias: H13Alias;
  email: string;
  password: string;
  municipio?: string;
  perfil?: string;
  role?: string;
}

interface CredentialFile {
  users: PrivateCredential[];
}

/** Checks only whether a non-secret test alias is configured; never returns credentials. */
export function hasH13Credential(alias: H13Alias): boolean {
  const credentialPath = process.env.H13_CREDENTIALS_FILE?.trim();
  if (!credentialPath) return false;
  try {
    const parsed = JSON.parse(readFileSync(credentialPath, "utf8")) as CredentialFile;
    return Array.isArray(parsed.users) && parsed.users.some((row) =>
      row?.alias === alias &&
      typeof row.email === "string" &&
      row.email.endsWith("@example.org") &&
      typeof row.password === "string" &&
      row.password.length > 0
    );
  } catch {
    return false;
  }
}

export interface H13Context {
  url: string;
  publishableKey: string;
  credentials: Map<H13Alias, PrivateCredential>;
  clients: Map<H13Alias | "anon", SupabaseClient>;
}

function readRequired(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`H13 test preflight: variável ${name} não configurada.`);
  return value;
}

export function requireRemoteTestOptIn(): void {
  if (process.env.H13_ENABLE_REMOTE_TESTS !== "1") {
    throw new Error(
      "H13 tests are opt-in. Defina H13_ENABLE_REMOTE_TESTS=1 para autorizar chamadas ao Supabase de teste."
    );
  }
}

export function mutationProbesEnabled(): boolean {
  return process.env.H13_ALLOW_MUTATION_PROBES === "1";
}

export function loadH13Context(): H13Context {
  requireRemoteTestOptIn();

  const url = readRequired("VITE_SUPABASE_URL").replace(/\/$/, "");
  const publishableKey = readRequired("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (url !== H13_PROJECT_URL) {
    throw new Error(
      `H13 test preflight recusou o destino. Esperado o projeto de teste ${H13_PROJECT_REF}; nenhuma chamada foi feita.`
    );
  }
  if (!publishableKey.startsWith("sb_publishable_")) {
    throw new Error(
      "H13 test preflight exige uma chave sb_publishable_; chaves secret/service_role não são aceitas."
    );
  }

  const credentialPath = readRequired("H13_CREDENTIALS_FILE");
  let parsed: CredentialFile;
  try {
    parsed = JSON.parse(readFileSync(credentialPath, "utf8")) as CredentialFile;
  } catch {
    throw new Error(
      "H13 test preflight não conseguiu ler o arquivo privado de credenciais; valores não são exibidos."
    );
  }
  if (!parsed || !Array.isArray(parsed.users)) {
    throw new Error("H13 test preflight: formato de credenciais inválido; esperado { users: [...] }.");
  }

  const requiredAliases: H13Alias[] = [
    "manager-a",
    "requester-a",
    "reader-a",
    "manager-b",
    "unbound",
  ];
  const acceptedAliases: H13Alias[] = [...requiredAliases, "admin-a", "linked-no-action", "compras-reader-a"];
  const credentials = new Map<H13Alias, PrivateCredential>();
  for (const row of parsed.users) {
    if (
      typeof row?.alias === "string" &&
      typeof row.email === "string" &&
      typeof row.password === "string" &&
      row.email.endsWith("@example.org") &&
      acceptedAliases.includes(row.alias as H13Alias)
    ) {
      credentials.set(row.alias as H13Alias, row);
    }
  }
  const missing = requiredAliases.filter((alias) => !credentials.has(alias));
  if (missing.length) {
    throw new Error(`H13 test preflight: credenciais ausentes para: ${missing.join(", ")}.`);
  }

  return { url, publishableKey, credentials, clients: new Map() };
}

function newClient(context: H13Context): SupabaseClient {
  return createClient(context.url, context.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function signedInClient(
  context: H13Context,
  alias: H13Alias
): Promise<SupabaseClient> {
  const existing = context.clients.get(alias);
  if (existing) return existing;

  const credential = context.credentials.get(alias);
  if (!credential) throw new Error(`H13 test preflight: alias ${alias} não está disponível.`);
  const client = newClient(context);
  const { error } = await client.auth.signInWithPassword({
    email: credential.email,
    password: credential.password,
  });
  if (error) {
    throw new Error(
      `H13 Auth falhou para a persona ${alias} (HTTP ${error.status ?? "?"}); senha omitida.`
    );
  }
  context.clients.set(alias, client);
  return client;
}

export function anonymousClient(context: H13Context): SupabaseClient {
  const existing = context.clients.get("anon");
  if (existing) return existing;
  const client = newClient(context);
  context.clients.set("anon", client);
  return client;
}

export async function closeH13Sessions(context: H13Context | undefined): Promise<void> {
  if (!context) return;
  const sessions = [...context.clients.entries()].filter(([alias]) => alias !== "anon");
  const results = await Promise.all(
    sessions.map(async ([alias, client]) => ({
      alias,
      result: await client.auth.signOut(),
    }))
  );
  const failed = results.filter(({ result }) => result.error).map(({ alias }) => alias);
  if (failed.length) {
    throw new Error(`H13 cleanup não conseguiu encerrar a sessão de: ${failed.join(", ")}.`);
  }
}

export function newH13Marker(): string {
  return `H13-${new Date().toISOString().replace(/[-:.TZ]/g, "")}-${randomUUID()}`;
}

export function isSqlError(
  error: { code?: string | null } | null | undefined,
  expectedCode: string
): boolean {
  return Boolean(error && error.code === expectedCode);
}
