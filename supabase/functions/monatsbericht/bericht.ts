// Baut das Monats-PDF aus Katalog und Plänen. Enthält nur Plandaten, nie die privaten Checklisten.
// Aufbau: Seite 1 Übersicht aller Auszubildenden, danach je Person eine eigene Seite.
// Ohne Daten zeigt das PDF denselben Aufbau mit einer Vorlage-Seite.
import { PDFDocument, PDFName, PDFPage, PDFString, PDFFont, StandardFonts, rgb, RGB } from "npm:pdf-lib@1.17.1";

type Einsatz = { id: string; stationId: string; von: string; bis: string; ort?: string; hinweis?: string };
type Station = { id: string; titel: string; kurz?: string; typ?: string; status?: string; reihe?: number; lz?: string[]; ort?: string; dauer?: string; ansprech?: string };
type Inhalt = { id: string; titel: string; stationId?: string; art?: string; url?: string; beschreibung?: string };
export type Plan = { owner: string; name?: string; beruf?: string; jahr?: string; einsaetze?: Einsatz[]; erledigt?: Record<string, number>;
  beginn?: string; ende?: string; status?: string; endeNeu?: string; betriebsanteil?: number };
const ASTATUS: Record<string, string> = { regulaer: "Regulär", verkuerzung: "Verkürzung geplant", verkuerzt: "Verkürzt", beendigung: "Vorzeitige Beendigung" };
export type Katalog = { stationen?: Station[]; inhalte?: Inhalt[] };

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = {
  text: hex("#1d1a1e"), grau: hex("#6e6870"), linie: hex("#d9d2dc"), hell: hex("#f7f3f6"), weiss: rgb(1, 1, 1),
  akzent: hex("#7e3167"), akzentHell: hex("#f4eef3"), gold: hex("#ffcc66"),
  gruen: hex("#2e7d32"), gruenHell: hex("#e6f3e6"), gelb: hex("#9a5c00"), gelbHell: hex("#fdf3e0"),
  lila: hex("#5b4a9e"), lilaHell: hex("#ecebf7"), grauHell: hex("#ece6eb"), rot: hex("#b3261e"), rotHell: hex("#fbeaea"),
};
const TYP: Record<string, string> = { intern: "Hospitanzen im Haus", extern: "Externe Hospitanzen", training: "Trainings und Coachings" };
const TYP_KURZ: Record<string, string> = { intern: "Im Haus", extern: "Extern", training: "Trainings" };
const ART: Record<string, string> = { video: "Video", datei: "Datei", link: "Link" };

const fd = (s: string) => { const [y, m, d] = (s || "").split("-"); return d ? `${d}.${m}.${y}` : ""; };
// Standardschrift kann nur WinAnsi: alles andere ersetzen, damit das PDF nie scheitert
const sauber = (t: unknown) => String(t ?? "").replace(/[✓✔]/g, "x").replace(/[\r\n\t]+/g, " ").replace(/[^\x20-\x7E\xA0-\xFF–—„“”‘’‚…€]/g, "?");

type Status = { text: string; farbe: RGB; grund: RGB; fertig: boolean; laeuft?: boolean };

export async function baueBericht(katalog: Katalog, plaene: Plan[], stichtag: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sauber("Ausbildungsplan – Monatsübersicht " + fd(stichtag)));
  pdf.setAuthor("KTS Singen · Ausbildungsplan");
  const f = await pdf.embedFont(StandardFonts.Helvetica), fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const B = 595.28, H = 841.89, R = 42, INNEN = B - 2 * R;
  const monat = new Date(stichtag + "T12:00:00Z").toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "Europe/Berlin" });
  const stationen = [...(katalog.stationen || [])].sort((a, b) => (a.reihe ?? 99) - (b.reihe ?? 99) || (a.titel || "").localeCompare(b.titel || ""));
  const station = (id: string) => stationen.find((s) => s.id === id);
  const inhalte = katalog.inhalte || [];

  let page: PDFPage = pdf.addPage([B, H]);
  let y = 0;
  const w = (t: string, font: PDFFont, g: number) => font.widthOfTextAtSize(sauber(t), g);
  const zeichne = (t: string, x: number, yy: number, o: { font?: PDFFont; g?: number; farbe?: RGB } = {}) =>
    page.drawText(sauber(t), { x, y: yy, size: o.g ?? 9, font: o.font ?? f, color: o.farbe ?? C.text });
  const umbruch = (t: string, font: PDFFont, g: number, breite: number) => {
    const worte = sauber(t).split(" "), z: string[] = []; let a = "";
    for (const x of worte) { const n = a ? a + " " + x : x; if (font.widthOfTextAtSize(n, g) > breite && a) { z.push(a); a = x; } else a = n; }
    if (a) z.push(a); return z.length ? z : [""];
  };
  const kuerze = (t: string, font: PDFFont, g: number, breite: number) => {
    let s = sauber(t); if (font.widthOfTextAtSize(s, g) <= breite) return s;
    while (s.length > 1 && font.widthOfTextAtSize(s + "…", g) > breite) s = s.slice(0, -1);
    return s + "…";
  };
  const rund = (x: number, yy: number, bw: number, bh: number, r: number, farbe: RGB, rand?: RGB) => {
    r = Math.min(r, bh / 2, bw / 2);
    const p = `M ${r} 0 H ${bw - r} Q ${bw} 0 ${bw} ${r} V ${bh - r} Q ${bw} ${bh} ${bw - r} ${bh} H ${r} Q 0 ${bh} 0 ${bh - r} V ${r} Q 0 0 ${r} 0 Z`;
    page.drawSvgPath(p, { x, y: yy + bh, color: farbe, borderColor: rand, borderWidth: rand ? 0.7 : 0 });
  };
  const pille = (t: string, x: number, yy: number, farbe: RGB, grund: RGB, g = 7.5) => {
    const bw = w(t, fb, g) + 12; rund(x, yy - 3.5, bw, g + 7, 7, grund); zeichne(t, x + 6, yy, { font: fb, g, farbe }); return bw;
  };
  const link = (url: string, x: number, yy: number, bw: number, bh: number) => {
    const ref = pdf.context.register(pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x, yy, x + bw, yy + bh], Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) } }));
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (annots && "push" in annots) (annots as unknown as { push: (r: unknown) => void }).push(ref);
    else page.node.set(PDFName.of("Annots"), pdf.context.obj([ref]));
  };
  const balken = (x: number, yy: number, bw: number, q: number, farbe = C.akzent) => {
    rund(x, yy, bw, 5, 2.5, C.grauHell); if (q > 0) rund(x, yy, Math.max(5, bw * Math.min(1, q)), 5, 2.5, farbe);
  };
  const farbeTyp = (t: string) => t === "training" ? C.gelb : t === "extern" ? C.lila : C.akzent;

  // Kopf jeder Seite
  const kopf = (unterzeile: string) => {
    page.drawRectangle({ x: 0, y: H - 62, width: B, height: 62, color: C.text });
    page.drawRectangle({ x: 0, y: H - 65, width: B, height: 3, color: C.gold });
    zeichne("KTS Singen · Ausbildungsplan", R, H - 32, { font: fb, g: 15, farbe: C.weiss });
    zeichne(unterzeile, R, H - 49, { g: 9, farbe: C.gold });
    const st = "Stand " + fd(stichtag); zeichne(st, B - R - w(st, f, 9), H - 32, { g: 9, farbe: hex("#dddddd") });
    y = H - 95;
  };
  const neueSeite = (unterzeile: string) => { page = pdf.addPage([B, H]); kopf(unterzeile); };
  const platz = (h: number, unterzeile: string) => { if (y - h < 50) { neueSeite(unterzeile + " (Fortsetzung)"); return true; } return false; };
  const abschnitt = (t: string, unterzeile: string, mitInhalt = 40) => {
    platz(28 + mitInhalt, unterzeile);
    zeichne(t, R, y - 11, { font: fb, g: 11.5, farbe: C.akzent });
    page.drawRectangle({ x: R, y: y - 17, width: INNEN, height: 0.8, color: C.linie });
    y -= 24;
  };

  // Status je Station für eine Person
  const status = (p: Plan | null, s: Station): Status & { e?: Einsatz } => {
    const l = (p?.einsaetze || []).filter((e) => e.stationId === s.id).sort((a, b) => (a.von || "").localeCompare(b.von || ""));
    const lauf = l.find((e) => e.von <= stichtag && stichtag <= e.bis);
    if (lauf) return { text: "läuft", farbe: C.weiss, grund: C.akzent, fertig: false, laeuft: true, e: lauf };
    const fertig = [...l].reverse().find((e) => e.bis < stichtag);
    if (fertig) return { text: "abgeschlossen", farbe: C.gruen, grund: C.gruenHell, fertig: true, e: fertig };
    const kommt = l.find((e) => e.von > stichtag);
    const er = p?.erledigt || {};
    if (er["s:" + s.id]) return { text: "bestätigt erledigt", farbe: C.gruen, grund: C.gruenHell, fertig: true, e: kommt };
    if (kommt) return { text: "geplant", farbe: C.lila, grund: C.lilaHell, fertig: false, e: kommt };
    const n = (s.lz || []).filter((z) => er["z:" + s.id + ":" + z]).length;
    if (n) return { text: `teilweise (${n}/${(s.lz || []).length} Lernziele)`, farbe: C.gelb, grund: C.gelbHell, fertig: false };
    if (s.status && s.status !== "aktiv") return { text: "Angebot in Vorbereitung", farbe: C.grau, grund: C.grauHell, fertig: false };
    return { text: "noch offen", farbe: C.grau, grund: C.grauHell, fertig: false };
  };
  const zaehle = (p: Plan | null, typ: string) => {
    const l = stationen.filter((s) => s.typ === typ);
    return { ok: l.filter((s) => status(p, s).fertig).length, n: l.length };
  };
  const aktuell = (p: Plan | null) => {
    const l = [...(p?.einsaetze || [])].sort((a, b) => (a.von || "").localeCompare(b.von || ""));
    return { jetzt: l.find((e) => e.von <= stichtag && stichtag <= e.bis), naechst: l.find((e) => e.von > stichtag) };
  };

  // Machbarkeit bei Verkürzung/Beendigung (gleiche Rechnung wie in der Seite)
  const pdt = (x: string) => new Date(x + "T12:00:00Z").getTime();
  const wochenZw = (a: string, b: string) => Math.max(0, (pdt(b) - pdt(a)) / (7 * 864e5));
  const dauerW = (s: Station) => { const d = (s.dauer || "").toLowerCase(); let m;
    if ((m = d.match(/(\d+)\s*woche/))) return +m[1]; if ((m = d.match(/(\d+)\s*tag/))) return +m[1] / 5; return 1; };
  const zielEnde = (p: Plan) => p.status && p.status !== "regulaer" && p.endeNeu ? p.endeNeu : p.ende;
  const machbar = (p: Plan) => {
    const ziel = zielEnde(p); if (!ziel) return null;
    const anteil = Math.min(100, Math.max(10, +(p.betriebsanteil || 60))) / 100;
    const l = p.einsaetze || [], er = p.erledigt || {};
    const offen: { s: Station; w: number }[] = [];
    for (const s of stationen) {
      if (er["s:" + s.id] || l.some((e) => e.stationId === s.id && e.bis < stichtag)) continue;
      const g = l.filter((e) => e.stationId === s.id && e.bis >= stichtag);
      if (g.length) offen.push({ s, w: g.reduce((a, e) => a + wochenZw(e.von > stichtag ? e.von : stichtag, e.bis) + 1 / 7, 0) });
      else if (s.typ === "intern" && s.status === "aktiv") offen.push({ s, w: dauerW(s) });
    }
    const bedarf = offen.reduce((a, x) => a + x.w, 0), verfuegbar = wochenZw(stichtag, ziel) * anteil;
    const nachEnde = l.filter((e) => e.bis > ziel);
    const ampel = nachEnde.length || bedarf > verfuegbar ? "rot" : bedarf > verfuegbar * 0.8 ? "gelb" : "gruen";
    return { ziel, bedarf, verfuegbar, offen, nachEnde, ampel, anteil };
  };
  const wo = (x: number) => (Math.round(x * 2) / 2).toLocaleString("de-DE");

  /* ---------------- Seite 1: Übersicht ---------------- */
  const titelUebersicht = `Monatsübersicht ${monat}`;
  kopf(titelUebersicht);
  zeichne("Übersicht aller Auszubildenden", R, y - 16, { font: fb, g: 19 });
  y -= 32;
  for (const z of umbruch("Stand der Einsätze, Hospitanzen und Trainings je Person. Enthalten sind nur Plandaten und der von der Ausbildungsleitung bestätigte Stand. Die persönlichen Checklisten der Auszubildenden sind nicht enthalten.", f, 9, INNEN)) { zeichne(z, R, y - 9, { g: 9, farbe: C.grau }); y -= 13; }
  y -= 10;

  const sortiert = [...plaene].sort((a, b) => (a.name || a.owner).localeCompare(b.name || b.owner, "de"));
  const in30 = new Date(new Date(stichtag + "T12:00:00Z").getTime() + 30 * 864e5).toISOString().slice(0, 10);
  const kz = [
    { k: "Auszubildende", v: String(sortiert.length) },
    { k: "Aktuell im Einsatz", v: String(sortiert.filter((p) => aktuell(p).jetzt).length) },
    { k: "Starts in 30 Tagen", v: String(sortiert.reduce((a, p) => a + (p.einsaetze || []).filter((e) => e.von > stichtag && e.von <= in30).length, 0)) },
    { k: "Ohne geplanten Einsatz", v: String(sortiert.filter((p) => !aktuell(p).jetzt && !aktuell(p).naechst).length) },
  ];
  const kw = (INNEN - 3 * 10) / 4;
  kz.forEach((x, i) => {
    const xx = R + i * (kw + 10);
    rund(xx, y - 58, kw, 58, 8, C.akzentHell);
    zeichne(x.v, xx + 12, y - 32, { font: fb, g: 22, farbe: C.akzent });
    zeichne(x.k, xx + 12, y - 48, { g: 8.5, farbe: C.grau });
  });
  y -= 80;

  const sp = [{ t: "Name", x: 0, b: 140 }, { t: "Aktuell / als Nächstes", x: 140, b: 138 }, { t: "Im Haus", x: 278, b: 77 }, { t: "Extern", x: 355, b: 77 }, { t: "Trainings", x: 432, b: 79 }];
  const typen = ["intern", "extern", "training"] as const;
  const tabKopf = () => {
    rund(R, y - 22, INNEN, 22, 5, C.akzentHell);
    for (const s of sp) zeichne(s.t.toUpperCase(), R + s.x + 8, y - 14.5, { font: fb, g: 7.5, farbe: C.akzent });
    y -= 22;
  };
  tabKopf();
  if (!sortiert.length) {
    for (let i = 0; i < 5; i++) {
      const zh = 40;
      if (i % 2) page.drawRectangle({ x: R, y: y - zh, width: INNEN, height: zh, color: C.hell });
      zeichne(i === 0 ? "Noch keine Auszubildenden angelegt" : "–", R + 8, y - 16, { font: i === 0 ? fb : f, g: 9, farbe: C.grau });
      if (i === 0) zeichne("Hier erscheint je Person eine Zeile.", R + 8, y - 28, { g: 7.5, farbe: C.grau });
      typen.forEach((t, k) => {
        const s = sp[k + 2];
        zeichne(`0 von ${zaehle(null, t).n}`, R + s.x + 8, y - 16, { g: 8.5, farbe: C.grau });
        balken(R + s.x + 8, y - 28, s.b - 18, 0);
      });
      y -= zh;
    }
  }
  sortiert.forEach((p, i) => {
    const zh = 40;
    if (platz(zh, titelUebersicht)) tabKopf();
    if (i % 2) page.drawRectangle({ x: R, y: y - zh, width: INNEN, height: zh, color: C.hell });
    zeichne(kuerze(p.name || p.owner, fb, 9.5, sp[0].b - 12), R + 8, y - 16, { font: fb, g: 9.5 });
    const mb0 = machbar(p);
    if ((p.status && p.status !== "regulaer") || (mb0 && mb0.ampel !== "gruen")) {
      const mb = mb0;
      const t = ASTATUS[p.status || "regulaer"] + (zielEnde(p) ? " · " + fd(zielEnde(p)!) : "") + (mb && p.status !== "beendigung" && mb.ampel !== "gruen" ? (mb.ampel === "rot" ? " · nicht machbar" : " · knapp") : "");
      zeichne(kuerze(t, fb, 7.5, sp[0].b - 12), R + 8, y - 28, { font: fb, g: 7.5, farbe: p.status === "beendigung" || mb?.ampel === "rot" ? C.rot : C.gelb });
    } else zeichne(kuerze([p.beruf, p.jahr ? p.jahr + ". Jahr" : ""].filter(Boolean).join(" · "), f, 7.5, sp[0].b - 12), R + 8, y - 28, { g: 7.5, farbe: C.grau });
    const a = aktuell(p);
    if (a.jetzt) {
      zeichne(kuerze(station(a.jetzt.stationId)?.titel || "Einsatz", fb, 8.5, sp[1].b - 12), R + sp[1].x + 8, y - 16, { font: fb, g: 8.5 });
      zeichne("läuft bis " + fd(a.jetzt.bis), R + sp[1].x + 8, y - 28, { g: 7.5, farbe: C.akzent });
    } else if (a.naechst) {
      zeichne(kuerze(station(a.naechst.stationId)?.titel || "Einsatz", f, 8.5, sp[1].b - 12), R + sp[1].x + 8, y - 16, { g: 8.5 });
      zeichne("ab " + fd(a.naechst.von), R + sp[1].x + 8, y - 28, { g: 7.5, farbe: C.lila });
    } else zeichne("kein Einsatz geplant", R + sp[1].x + 8, y - 16, { g: 8.5, farbe: C.rot });
    typen.forEach((t, k) => {
      const c = zaehle(p, t), s = sp[k + 2];
      zeichne(`${c.ok} von ${c.n}`, R + s.x + 8, y - 16, { font: fb, g: 8.5 });
      balken(R + s.x + 8, y - 28, s.b - 18, c.n ? c.ok / c.n : 0, farbeTyp(t));
    });
    y -= zh;
  });
  page.drawRectangle({ x: R, y, width: INNEN, height: 0.8, color: C.linie });
  y -= 16;
  zeichne("Gezählt werden abgeschlossene und von der Ausbildungsleitung als erledigt bestätigte Stationen je Bereich. Details je Person auf den folgenden Seiten.", R, y - 8, { g: 7.5, farbe: C.grau });

  /* ---------------- je Person eine Seite ---------------- */
  const personen: (Plan | null)[] = sortiert.length ? sortiert : [null];
  for (const p of personen) {
    const name = p ? (p.name || p.owner) : "Vorlage: so sieht die Seite je Person aus";
    const unter = `${titelUebersicht} · ${p ? (p.name || p.owner) : "Vorlage"}`;
    neueSeite(unter);
    zeichne(kuerze(name, fb, 19, INNEN), R, y - 16, { font: fb, g: 19 });
    y -= 30;
    zeichne(p ? [p.beruf, p.jahr ? p.jahr + ". Ausbildungsjahr" : ""].filter(Boolean).join(" · ") || " " : "Ausbildungsberuf · Ausbildungsjahr", R, y - 9, { g: 9, farbe: C.grau });
    y -= 26;

    const a = aktuell(p);
    const kb = 196, kh = 70;
    rund(R, y - kh, kb, kh, 8, C.akzent);
    zeichne(a.jetzt ? "AKTUELL" : a.naechst ? "ALS NÄCHSTES" : "AKTUELL", R + 12, y - 18, { font: fb, g: 7.5, farbe: C.gold });
    const e0 = a.jetzt || a.naechst, s0 = e0 && station(e0.stationId);
    umbruch(s0 ? s0.titel : "Kein Einsatz geplant", fb, 11.5, kb - 24).slice(0, 2).forEach((z, i) => zeichne(z, R + 12, y - 33 - i * 12.5, { font: fb, g: 11.5, farbe: C.weiss }));
    if (e0) zeichne(`${fd(e0.von)} – ${fd(e0.bis)}`, R + 12, y - kh + 9, { g: 8, farbe: C.weiss });
    const rb = (INNEN - kb - 3 * 8) / 3;
    typen.forEach((t, k) => {
      const xx = R + kb + 8 + k * (rb + 8), c = zaehle(p, t);
      rund(xx, y - kh, rb, kh, 8, C.weiss, C.linie);
      zeichne(TYP_KURZ[t].toUpperCase(), xx + 10, y - 18, { font: fb, g: 7.5, farbe: C.grau });
      zeichne(String(c.ok), xx + 10, y - 44, { font: fb, g: 22, farbe: farbeTyp(t) });
      zeichne("von " + c.n, xx + 14 + w(String(c.ok), fb, 22), y - 44, { g: 9, farbe: C.grau });
      balken(xx + 10, y - kh + 12, rb - 20, c.n ? c.ok / c.n : 0, farbeTyp(t));
    });
    y -= kh + 14;

    // Ausbildungszeit und Machbarkeit
    if (p && (p.beginn || p.ende || (p.status && p.status !== "regulaer"))) {
      abschnitt("Ausbildungszeit", unter, 30);
      const st = p.status || "regulaer";
      zeichne(`Beginn ${p.beginn ? fd(p.beginn) : "–"} · reguläres Ende ${p.ende ? fd(p.ende) : "–"}${st !== "regulaer" && p.endeNeu ? " · neues Ende " + fd(p.endeNeu) : ""}`, R, y - 9, { g: 9 });
      if (st !== "regulaer") pille(ASTATUS[st], B - R - w(ASTATUS[st], fb, 7.5) - 12, y - 9, st === "beendigung" ? C.rot : C.gelb, st === "beendigung" ? C.rotHell : C.gelbHell);
      y -= 18;
      const mb = machbar(p);
      if (mb) {
        const farbe = st === "beendigung" ? C.grau : mb.ampel === "rot" ? C.rot : mb.ampel === "gelb" ? C.gelb : C.gruen;
        const grund = st === "beendigung" ? C.grauHell : mb.ampel === "rot" ? C.rotHell : mb.ampel === "gelb" ? C.gelbHell : C.gruenHell;
        const kopfT = st === "beendigung" ? `Ausbildung endet vorzeitig am ${fd(mb.ziel)}. Bis dahin noch offen: ${mb.offen.length} Stationen.`
          : `${{ gruen: "Machbar", gelb: "Knapp", rot: "So nicht machbar" }[mb.ampel]}: offene Stationen ca. ${wo(mb.bedarf)} Wochen, verfügbar bis ${fd(mb.ziel)} ca. ${wo(mb.verfuegbar)} Wochen im Betrieb (${Math.round(mb.anteil * 100)} %).`;
        const zeilen2 = [...umbruch(kopfT, fb, 8.5, INNEN - 24)];
        const rest = [
          ...(mb.offen.length ? umbruch("Offen: " + mb.offen.map((x) => `${x.s.titel} (${wo(x.w)} Wo.)`).join(", "), f, 8, INNEN - 24) : []),
          ...(mb.nachEnde.length ? umbruch("Einsätze nach dem Ende: " + mb.nachEnde.map((e) => `${station(e.stationId)?.titel || "?"} (${fd(e.von)})`).join(", "), f, 8, INNEN - 24) : []),
        ];
        const bh = 12 + zeilen2.length * 11 + rest.length * 10.5;
        platz(bh + 6, unter);
        rund(R, y - bh, INNEN, bh, 6, grund);
        page.drawRectangle({ x: R, y: y - bh, width: 4, height: bh, color: farbe });
        let yy = y - 14;
        zeilen2.forEach((z) => { zeichne(z, R + 12, yy, { font: fb, g: 8.5, farbe: C.text }); yy -= 11; });
        rest.forEach((z) => { zeichne(z, R + 12, yy, { g: 8, farbe: C.text }); yy -= 10.5; });
        y -= bh + 12;
      }
    }

    for (const t of typen) {
      const l = stationen.filter((s) => s.typ === t);
      abschnitt(TYP[t], unter, Math.min(l.length, 3) * 20);
      if (!l.length) { zeichne("Noch keine Stationen in diesem Bereich.", R, y - 9, { g: 8.5, farbe: C.grau }); y -= 20; continue; }
      l.forEach((s, i) => {
        const st = status(p, s), zh = 17;
        platz(zh, unter);
        if (i % 2) page.drawRectangle({ x: R, y: y - zh, width: INNEN, height: zh, color: C.hell });
        zeichne(kuerze(s.titel, f, 9, 230), R + 8, y - 12, { g: 9 });
        const zeit = st.e ? `${fd(st.e.von)} – ${fd(st.e.bis)}` : (s.dauer ? "Dauer: " + s.dauer : "");
        zeichne(kuerze(zeit, f, 8, 140), R + 248, y - 12, { g: 8, farbe: C.grau });
        pille(st.text, R + INNEN - (w(st.text, fb, 7.5) + 12) - 6, y - 11.5, st.farbe, st.grund);
        y -= zh;
      });
      y -= 8;
    }

    const hinw = (p?.einsaetze || []).filter((e) => e.hinweis && e.bis >= stichtag).sort((a2, b2) => (a2.von || "").localeCompare(b2.von || ""));
    abschnitt("Hinweise zu laufenden und kommenden Einsätzen", unter, 20);
    if (!hinw.length) { zeichne("Keine Hinweise eingetragen.", R, y - 9, { g: 8.5, farbe: C.grau }); y -= 22; }
    for (const e of hinw) {
      const z = umbruch(e.hinweis || "", f, 8.5, INNEN - 130);
      platz(z.length * 12 + 6, unter);
      zeichne(kuerze(station(e.stationId)?.titel || "", fb, 8.5, 118), R, y - 9, { font: fb, g: 8.5 });
      z.forEach((zz, i) => zeichne(zz, R + 126, y - 9 - i * 12, { g: 8.5 }));
      y -= z.length * 12 + 8;
    }
    y -= 6;

    const meine = new Set((p?.einsaetze || []).map((e) => e.stationId));
    const inh = inhalte.filter((i) => !i.stationId || !p || meine.has(i.stationId));
    abschnitt("Lerninhalte, Links und Videos", unter, 20);
    if (!inh.length) { zeichne("Noch keine Lerninhalte hinterlegt.", R, y - 9, { g: 8.5, farbe: C.grau }); y -= 22; }
    for (const i of inh) {
      const url = i.url && /^https?:\/\//.test(i.url) ? i.url : "";
      const bz = i.beschreibung ? umbruch(i.beschreibung, f, 8, INNEN - 60) : [];
      platz(26 + bz.length * 11, unter);
      const pw = pille(ART[i.art || ""] || "Inhalt", R, y - 10, C.akzent, C.akzentHell, 7);
      const zu = kuerze(i.stationId ? station(i.stationId)?.titel || "" : "für alle", f, 7.5, 125);
      zeichne(kuerze(i.titel, fb, 9, INNEN - pw - 20 - w(zu, f, 7.5)), R + pw + 8, y - 10, { font: fb, g: 9 });
      zeichne(zu, B - R - w(zu, f, 7.5), y - 10, { g: 7.5, farbe: C.grau });
      y -= 14;
      bz.forEach((z) => { zeichne(z, R + pw + 8, y - 8, { g: 8, farbe: C.grau }); y -= 11; });
      if (url) {
        const u = kuerze(url, f, 7.5, INNEN - pw - 8);
        zeichne(u, R + pw + 8, y - 8, { g: 7.5, farbe: C.lila });
        link(url, R + pw + 8, y - 10, w(u, f, 7.5), 11);
        y -= 11;
      }
      y -= 8;
    }
  }

  const seiten = pdf.getPages();
  seiten.forEach((s, i) => {
    s.drawRectangle({ x: R, y: 38, width: INNEN, height: 0.6, color: C.linie });
    s.drawText(sauber("Automatisch erstellt aus dem KTS-Ausbildungsplan · nur Planungsstand, keine Bewertung"), { x: R, y: 26, size: 7, font: f, color: C.grau });
    const t = sauber(`Seite ${i + 1} von ${seiten.length}`);
    s.drawText(t, { x: B - R - f.widthOfTextAtSize(t, 7), y: 26, size: 7, font: f, color: C.grau });
  });
  return await pdf.save();
}
