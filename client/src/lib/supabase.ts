import { authStorage } from "../mia/session";
import { createClient } from "@supabase/supabase-js";

// Valores publicáveis do navegador. Variáveis de build podem substituí-los;
// o fallback garante que o Pages continue funcional mesmo sem Actions Variables.
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || "https://qgkjnzcqjhhqdgxmvtew.supabase.co";
const supabasePublishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() || "sb_publishable_gbXPIpkbYvf3YKITplkjpg_eKrPHhYw";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
export const supabase = createClient(supabaseUrl, supabasePublishableKey, { auth: { storage: typeof window === "undefined" ? undefined : authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
