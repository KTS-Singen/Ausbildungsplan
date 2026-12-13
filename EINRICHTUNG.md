# Einrichtung in 7 Schritten (ca. 30 Minuten)

Alles passiert im Browser auf supabase.com und github.com. Programmieren muss man nichts, nur kopieren und einfügen.

## 1. Eigenes Supabase-Projekt anlegen
Auf supabase.com mit dem bestehenden Konto anmelden, **New project**:
- Name: `kts-ausbildung`
- Datenbank-Passwort: mit „Generate a password“ erzeugen und sicher ablegen (wird später nicht gebraucht)
- Region: **Frankfurt (eu-central-1)**

Wichtig: bitte **nicht** das Projekt vom Mediaplaner nehmen. Dort würde jeder Login einer oder eines Auszubildenden als angemeldeter Nutzer gelten und könnte je nach den dortigen Regeln auch Mediaplaner und Spielplan lesen oder ändern.

## 2. Tabellen und Zugriffsregeln anlegen
Im neuen Projekt links **SQL Editor**, folgendes einfügen, an den **drei** Stellen `admin@kts-singen.de` die eigene Admin-E-Mail eintragen, **Run**:

```sql
-- Stationskatalog und Pläne
create table public.ausbildung (
  id text primary key,
  owner text,
  version integer not null default 1,
  daten jsonb not null default '{}'::jsonb
);
alter table public.ausbildung enable row level security;
revoke all on public.ausbildung from anon;
grant select, insert, update, delete on public.ausbildung to authenticated;

-- Lesen: den Katalog alle Angemeldeten, einen Plan nur die jeweilige Person, alles der Admin
create policy "lesen" on public.ausbildung for select to authenticated
using (
  id = 'katalog'
  or lower(owner) = lower(auth.jwt() ->> 'email')
  or lower(auth.jwt() ->> 'email') = lower('admin@kts-singen.de')
);

-- Anlegen, Ändern, Löschen: nur der Admin
create policy "admin schreibt" on public.ausbildung for all to authenticated
using      (lower(auth.jwt() ->> 'email') = lower('admin@kts-singen.de'))
with check (lower(auth.jwt() ->> 'email') = lower('admin@kts-singen.de'));

-- Persönliche Checkliste: jede und jeder Auszubildende liest und schreibt nur die eigene.
-- Für den Admin gibt es absichtlich keine Regel, er sieht die Häkchen in der Seite nicht.
create table public.ausbildung_haken (
  owner text primary key,
  daten jsonb not null default '{}'::jsonb
);
alter table public.ausbildung_haken enable row level security;
revoke all on public.ausbildung_haken from anon;
grant select, insert, update on public.ausbildung_haken to authenticated;
create policy "eigene haken" on public.ausbildung_haken for all to authenticated
using      (lower(owner) = lower(auth.jwt() ->> 'email'))
with check (lower(owner) = lower(auth.jwt() ->> 'email'));
```

Unten muss „Success. No rows returned“ stehen.

## 3. Selbstregistrierung abschalten
**Authentication → Sign In / Providers → Email**: „Allow new users to sign up“ **ausschalten** und speichern. Sonst könnte sich jeder über die öffentliche Seite selbst ein Konto anlegen. (Die Menünamen können bei Supabase leicht abweichen.)

## 4. Den eigenen Admin-Login anlegen
**Authentication → Users → Add user → Create new user**: die Admin-E-Mail aus Schritt 2 und ein eigenes Passwort, Häkchen bei **Auto Confirm User**.
Das ist der einzige Login, den du in Supabase von Hand anlegst. Alle Auszubildenden legst du danach im Ausbildungsplan selbst an.

## 5. Login-Verwaltung einrichten (Edge Function)
Damit du Auszubildende direkt im Tool anlegen, Passwörter neu vergeben und löschen kannst:
1. Links **Edge Functions → Deploy a new function → Via Editor**.
2. Als Namen genau `auszubildende` eintragen.
3. Den gesamten Inhalt der Datei `supabase/functions/auszubildende/index.ts` aus diesem Repository einfügen.
4. Oben in der Datei bei `ADMIN_EMAIL` die Admin-E-Mail eintragen.
5. **Deploy function**.

Die Funktion prüft bei jedem Aufruf selbst, ob der Admin-Login dahintersteht. Den geheimen Schlüssel, den sie dafür braucht, stellt Supabase intern bereit. Er steht nie in der Webseite.

## 6. Zugangsdaten in die Seite eintragen
**Project Settings → API Keys**: die Projekt-URL und den **Publishable key** (früher „anon public“) kopieren. In `index.html` ganz oben im Skript eintragen:

```js
const SB_URL = "https://xxxx.supabase.co";
const SB_KEY = "sb_publishable_…";
const ADMIN_EMAIL = "admin@kts-singen.de";   // dieselbe wie oben
```

Diese Werte dürfen öffentlich sein, wie beim Mediaplaner. Den **secret** bzw. **service_role key** niemals eintragen.

## 7. Als Webseite veröffentlichen
Repository `ausbildungsplan` öffentlich anlegen, alle Dateien hochladen („Add files via upload“), dann **Settings → Pages → Deploy from a branch → main / (root) → Save**. Nach ein bis zwei Minuten ist die Seite unter `https://kts-singen.github.io/ausbildungsplan/` erreichbar. Das Repository enthält keine personenbezogenen Daten.

## Danach: Auszubildende anlegen
Mit dem Admin-Login anmelden. Beim ersten Mal legt die Seite den Stationskatalog automatisch an.
Unter **Auszubildende → Auszubildende anlegen** E-Mail, Name, Beruf und Ausbildungsjahr eintragen. Das Tool legt Login und Plan an und zeigt einmalig ein Startpasswort, das du persönlich weitergibst.
Passwort vergessen: dort „Bearbeiten → Neues Passwort vergeben“. Jemand verlässt den Betrieb: „Bearbeiten → Löschen“ entfernt Plan, Login und Checkliste.

## Gut zu wissen
- Supabase pausiert Projekte im kostenlosen Tarif nach einer Woche ohne Zugriff. Dann im Dashboard wieder starten.
- Der Ordner `inhalte/` ist öffentlich. Dort nur unkritische Dateien ablegen, Videos lieber verlinken.
- Die Checkliste sieht in der Seite nur die jeweilige Person selbst. Wer im Supabase-Dashboard den Table Editor öffnet, sieht als Projektinhaber technisch alle Tabellen. Die Tabelle `ausbildung_haken` dort bitte nicht auswerten. Diese Abmachung hält die Checkliste frei von Leistungskontrolle.
- Im Demo-Modus (noch kein Server eingetragen) zeigt `?demo=azubi` am Ende der Adresse die Sicht der Auszubildenden.

## Monatsübersicht für Ausbildungsleitung und Geschäftsführung
Die Edge Function `monatsbericht` (Ordner `supabase/functions/monatsbericht/`) erstellt ein PDF mit Einsätzen und Startstand aller Auszubildenden. Die persönlichen Checklisten sind nie enthalten.
Im Tool unter **Auszubildende**: „Monatsübersicht (PDF)“ lädt sie herunter, „Testversand an mich“ schickt sie nur an den Admin, „Jetzt an alle senden“ an alle Empfänger.
Automatisch: am 1. jedes Monats um 7 Uhr (Sommerzeit 8 Uhr) über einen Zeitplan in der Datenbank (pg_cron, Job `monatsbericht`). Das Zugangs-Token liegt in der Tabelle `bericht_einstellung`, die nur Datenbank und Funktion lesen können.
Versand über Resend: Konto **mit der Admin-E-Mail** anlegen, API-Key mit „Sending access“ erzeugen und in Supabase unter **Edge Functions → Secrets** als `RESEND_API_KEY` eintragen. Ohne eigene Domain schickt Resend nur an die Konto-Adresse, der Bericht geht dann nur an den Admin. Mit einer eigenen, bei Resend verifizierten Domain zusätzlich das Secret `BERICHT_VON` setzen (z. B. `KTS Ausbildungsplan <ausbildung@eure-domain.de>`), dann geht er an alle Empfänger. Empfänger: Ausbildungsleitung und Geschäftsführung (Secret `BERICHT_AN`, kommagetrennt, überschreibt).

## Zweiter Admin-Zugang (Ausbildungsleitung)

Die Ausbildungsleitung (spiegelhalterm.stadthalle@singen.de) hat dieselben Rechte wie der Admin. Die Datenbank prüft das über die Funktion `public.ist_admin()`:

```sql
create or replace function public.ist_admin() returns boolean
language sql stable set search_path = ''
as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) in ('schwarzert.stadthalle@singen.de', 'spiegelhalterm.stadthalle@singen.de') $$;
alter policy "admin schreibt" on public.ausbildung using ((select public.ist_admin())) with check ((select public.ist_admin()));
alter policy "lesen" on public.ausbildung using (id = 'katalog' or lower(owner) = lower(auth.jwt() ->> 'email') or (select public.ist_admin()));
```

Dieselbe Liste steht in `index.html` (`WEITERE_ADMINS`) und in beiden Edge Functions. Die privaten Checklisten (`ausbildung_haken`) bleiben auch für die Ausbildungsleitung gesperrt. Den Login legt der Haupt-Admin im Tool unter „Auszubildende → Ausbildungsleitung“ an.

## Teamziel

Die Funktion `public.teamziel_stand(p_von date, p_bis date)` (security definer) liefert nur Summen über alle Auszubildenden: fällige Einsätze im Zeitraum, davon von der Leitung bestätigte, und geplante. Einzelwerte gibt sie nie zurück. Ausführen dürfen nur angemeldete Nutzer. Ziel, Zeitraum und Quote stehen im Katalog (`teamziel`) und werden im Tool unter „Zeitpläne“ eingestellt.
