# KTS-Ausbildungsplan

Informationsplattform für Auszubildende: wer ist wann wo, welche Stationen und Trainings gibt es, was lernt man dort, welche Lerninhalte gehören dazu.

Aufbau wie Mediaplaner und Spielplan: eine einzelne `index.html` auf GitHub Pages, Daten in Supabase.
Anders als dort: eigenes Supabase-Projekt, persönliche Logins, Auszubildende sehen nur den eigenen Plan und können nichts ändern. Nur der Admin-Zugang darf anlegen, ändern und löschen. Das prüft die Datenbank selbst, nicht nur die Webseite.

Wer nicht bei null anfängt, bekommt vom Admin einen Startstand (bereits absolvierte Stationen und Lernziele), der im eigenen Plan erscheint.

Es gibt keine Bewertung und keine Noten. Alle Auszubildenden haben eine persönliche Checkliste (Lernziele, Lerninhalte), die nur sie selbst sehen, auch der Admin nicht.

Einrichtung: siehe [EINRICHTUNG.md](EINRICHTUNG.md). Solange in `index.html` kein Server eingetragen ist, läuft die Seite im Demo-Modus mit Beispieldaten.
Login-Verwaltung für den Admin: `supabase/functions/auszubildende/index.ts` (Einrichtung Schritt 5).
