import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db =
  url && key
    ? createClient(url, key, { auth: { detectSessionInUrl: false } })
    : null;
export async function checkCloud() {
  if (!db) return "Supabase не настроен";
  const response = await fetch(url + "/auth/v1/settings", {
    headers: { apikey: key },
  });
  if (!response.ok) return "Auth недоступен · " + response.status;
  const settings = await response.json();
  return (
    "Auth доступен · регистрация " +
    (settings.disable_signup ? "закрыта" : "открыта")
  );
}
