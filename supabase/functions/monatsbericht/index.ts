// Edge Function "monatsbericht": erstellt die Monatsübersicht als PDF und schickt sie an die Ausbildungsleitung.
// Aufruf 1: zeitgesteuert (pg_cron) mit Header x-bericht-token (steht in Tabelle bericht_einstellung) -> versendet an alle Empfänger.
// Aufruf 2: vom Admin-Login aus der Seite -> liefert das PDF zum Herunterladen.
//           {"senden":"test"} schickt es nur an den Admin, {"senden":"alle"} an alle Empfänger.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { baueBericht } from "./bericht.ts";

const ADMIN_EMAIL = Deno.env.get("ADMIN_EMAIL") || "schwarzert.stadthalle@singen.de";
const ADMINS = [ADMIN_EMAIL, "spiegelhalterm.stadthalle@singen.de"].map((x) => x.toLowerCase());
// Empfänger des Monatsberichts: Ausbildungsleitung und Geschäftsführung (Secret BERICHT_AN überschreibt, kommagetrennt)
const EMPFAENGER = (Deno.env.get("BERICHT_AN") || "spiegelhalterm.stadthalle@singen.de, schwarzert.stadthalle@singen.de").split(",").map((x) => x.trim()).filter(Boolean);
// Absender: ohne eigene, bei Resend verifizierte Domain gilt der Resend-Testabsender.
// Der darf nur an die Adresse schicken, mit der das Resend-Konto angelegt ist (hier: Admin). Dann geht alles nur an den Admin.
// Sobald eine eigene Domain verifiziert ist: Secret BERICHT_VON setzen, z. B. "KTS Ausbildungsplan <ausbildung@eure-domain.de>".
const ABSENDER = Deno.env.get("BERICHT_VON") || "KTS Ausbildungsplan <onboarding@resend.dev>";
const NUR_ADMIN = /@resend\.dev>?$/i.test(ABSENDER.trim());
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function versenden(pdf: Uint8Array, stichtag: string, dateiname: string, an: string[], test: boolean) {
  const key = Deno.env.get("RESEND_API_KEY"), von = ABSENDER;
  if (!key) return { fehler: "Versand nicht eingerichtet: Secret RESEND_API_KEY fehlt" };
  const monat = new Date(stichtag + "T12:00:00Z").toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "Europe/Berlin" });
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: von, to: an, reply_to: ADMIN_EMAIL,
      subject: `${test ? "TEST · " : ""}Ausbildungsplan: Monatsübersicht ${monat}`,
      text: `Guten Tag,\n\nim Anhang die automatische Monatsübersicht des KTS-Ausbildungsplans, Stand ${stichtag.split("-").reverse().join(".")}.\nEnthalten sind Einsätze und der von der Ausbildungsleitung bestätigte Stand je Auszubildender. Die persönlichen Checklisten sind nicht enthalten.\n\nRückfragen bitte an ${ADMIN_EMAIL}.`,
      attachments: [{ filename: dateiname, content: encodeBase64(pdf) }],
    }),
  });
  if (!r.ok) return { fehler: "Versand fehlgeschlagen: " + r.status + " " + (await r.text()).slice(0, 300) };
  return { ok: true, an };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ fehler: "Nur POST" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

  const tokenIst = req.headers.get("x-bericht-token") || "";
  let zeitgesteuert = false;
  if (tokenIst) {
    const { data: e } = await db.from("bericht_einstellung").select("token").eq("id", 1).maybeSingle();
    if (!e?.token || e.token !== tokenIst) return json({ fehler: "Nicht berechtigt" }, 403);
    zeitgesteuert = true;
  }
  else {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: wer } = await db.auth.getUser(jwt);
    if (!wer?.user || !ADMINS.includes((wer.user.email || "").toLowerCase())) return json({ fehler: "Nicht berechtigt" }, 403);
  }
  let eingabe: { senden?: string } = {};
  try { eingabe = await req.json(); } catch { /* leer ist ok */ }

  const { data: rows, error } = await db.from("ausbildung").select("id,owner,daten");
  if (error) return json({ fehler: error.message }, 500);
  const katalog = rows.find((r) => r.id === "katalog")?.daten || {};
  const plaene = rows.filter((r) => r.id !== "katalog").map((r) => ({ owner: r.owner, ...r.daten }));
  const stichtag = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const pdf = await baueBericht(katalog, plaene, stichtag);
  const dateiname = `Ausbildungsplan_Monatsuebersicht_${stichtag}.pdf`;

  if (zeitgesteuert || eingabe.senden === "alle" || eingabe.senden === "test") {
    const test = !zeitgesteuert && eingabe.senden === "test";
    const v = await versenden(pdf, stichtag, dateiname, test || NUR_ADMIN ? [ADMIN_EMAIL] : EMPFAENGER, test);
    return json({ ...v, auszubildende: plaene.length }, "fehler" in v ? 500 : 200);
  }
  return new Response(new Blob([pdf as BlobPart], { type: "application/pdf" }), { headers: { ...cors, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${dateiname}"` } });
});
