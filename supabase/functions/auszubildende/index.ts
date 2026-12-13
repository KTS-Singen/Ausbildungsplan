// Edge Function "auszubildende": legt Logins für Auszubildende an, setzt Passwörter neu und löscht Logins.
// Nur der Admin-Zugang darf sie aufrufen. Die geheimen Schlüssel stellt Supabase selbst bereit,
// sie stehen nie in der Webseite.
import { createClient } from "npm:@supabase/supabase-js@2";

// Admin-E-Mail (dieselbe wie in Schritt 2 und in index.html). Ein Secret ADMIN_EMAIL in Supabase hat Vorrang.
const ADMIN_EMAIL = Deno.env.get("ADMIN_EMAIL") || "schwarzert.stadthalle@singen.de";
// Ausbildungsleitung mit denselben Rechten (muss zur Funktion public.ist_admin() in der Datenbank passen)
const WEITERE_ADMINS = ["spiegelhalterm.stadthalle@singen.de"];
const ADMINS = [ADMIN_EMAIL, ...WEITERE_ADMINS].map((x) => x.toLowerCase());

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const antwort = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return antwort({ fehler: "Nur POST" }, 405);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Wer ruft auf? Nur der Admin darf weiter.
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: wer } = await db.auth.getUser(token);
  const aufrufer = (wer?.user?.email || "").toLowerCase();
  if (!wer?.user || !ADMINS.includes(aufrufer)) {
    return antwort({ fehler: "Nicht berechtigt" }, 403);
  }

  let eingabe: { aktion?: string; email?: string; passwort?: string };
  try { eingabe = await req.json(); } catch { return antwort({ fehler: "Ungültige Anfrage" }, 400); }
  const email = String(eingabe.email || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return antwort({ fehler: "Ungültige E-Mail" }, 400);
  // Admin-Zugänge: nur der Haupt-Admin darf Logins der Ausbildungsleitung anlegen oder ein neues Passwort setzen, löschen geht hier nie.
  if (ADMINS.includes(email) && (email === ADMIN_EMAIL.toLowerCase() || email === aufrufer || aufrufer !== ADMIN_EMAIL.toLowerCase() || eingabe.aktion === "loeschen")) {
    return antwort({ fehler: "Dieser Admin-Zugang kann hier nicht geändert werden" }, 400);
  }

  const finde = async () => {
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const u = data.users.find((x) => (x.email || "").toLowerCase() === email);
      if (u) return u;
      if (data.users.length < 200) return null;
    }
    return null;
  };

  try {
    if (eingabe.aktion === "anlegen") {
      if (String(eingabe.passwort || "").length < 10) return antwort({ fehler: "Passwort zu kurz" }, 400);
      if (await finde()) return antwort({ fehler: "Login besteht bereits", vorhanden: true }, 409);
      const { error } = await db.auth.admin.createUser({ email, password: eingabe.passwort, email_confirm: true, user_metadata: { pw_aendern: true } });
      if (error) return antwort({ fehler: error.message }, 400);
      return antwort({ ok: true });
    }
    if (eingabe.aktion === "passwort") {
      if (String(eingabe.passwort || "").length < 10) return antwort({ fehler: "Passwort zu kurz" }, 400);
      const u = await finde();
      if (!u) return antwort({ fehler: "Login nicht gefunden" }, 404);
      const { error } = await db.auth.admin.updateUserById(u.id, { password: eingabe.passwort, user_metadata: { ...(u.user_metadata || {}), pw_aendern: true } });
      if (error) return antwort({ fehler: error.message }, 400);
      return antwort({ ok: true });
    }
    if (eingabe.aktion === "loeschen") {
      const u = await finde();
      if (!u) return antwort({ fehler: "Login nicht gefunden", nichtGefunden: true }, 404);
      const { error } = await db.auth.admin.deleteUser(u.id);
      if (error) return antwort({ fehler: error.message }, 400);
      // persönliche Checkliste gleich mit entfernen
      await db.from("ausbildung_haken").delete().eq("owner", email);
      return antwort({ ok: true });
    }
    return antwort({ fehler: "Unbekannte Aktion" }, 400);
  } catch (e) {
    return antwort({ fehler: String((e as Error)?.message || e) }, 500);
  }
});
