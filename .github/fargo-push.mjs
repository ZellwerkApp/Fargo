// Fargo: Push-Benachrichtigungen. Läuft alle 5 Minuten als GitHub-Action.
// Liest daten.enc.json (mit dem Secret FARGO_PW), schickt fällige Meldungen an die angemeldeten Geräte.
// Der VAPID-Schlüssel wird aus FARGO_PW abgeleitet: kein weiteres Secret nötig.
import fs from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const PW = process.env.FARGO_PW, DRY = !!process.env.DRY, NOW = process.env.NOW ? Date.parse(process.env.NOW) : Date.now();
if (!PW) { console.log("Secret FARGO_PW fehlt – Repository → Settings → Secrets and variables → Actions."); process.exit(0); }
const TZ = "Europe/Berlin", DIR = process.env.STATE_DIR || ".push-state", STATE = DIR + "/state.bin";
const te = new TextEncoder(), td = new TextDecoder(), { subtle } = crypto.webcrypto;
const b64u = b => Buffer.from(b).toString("base64url");

// --- VAPID-Schlüssel aus dem Familien-Passwort ---
const N = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
const roh = Buffer.from(crypto.hkdfSync("sha256", PW, "fargo-push", "vapid-p256-v1", 32));
const d = Buffer.from((BigInt("0x" + roh.toString("hex")) % (N - 1n) + 1n).toString(16).padStart(64, "0"), "hex");
const ecdh = crypto.createECDH("prime256v1"); ecdh.setPrivateKey(d);
const PUB = b64u(ecdh.getPublicKey());
if (!fs.existsSync("push-public.txt") || fs.readFileSync("push-public.txt", "utf8").trim() !== PUB) { fs.writeFileSync("push-public.txt", PUB + "\n"); console.log("Öffentlicher Push-Schlüssel geschrieben."); }
if (!fs.existsSync("daten.enc.json")) { console.log("Noch keine Fargo-Daten."); process.exit(0); }

// --- Daten entschlüsseln ---
const f = JSON.parse(fs.readFileSync("daten.enc.json", "utf8"));
const base = await subtle.importKey("raw", te.encode(PW), "PBKDF2", false, ["deriveKey"]);
const k = await subtle.deriveKey({ name: "PBKDF2", salt: Buffer.from(f.salt, "base64"), iterations: f.iter || 310000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
let db;
try { db = JSON.parse(td.decode(await subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(f.iv, "base64") }, k, Buffer.from(f.ct, "base64")))).db; }
catch (e) { console.log("FARGO_PW passt nicht zum Familien-Passwort in der App."); process.exit(1); }
const live = n => (db[n] || []).filter(x => !x.del);

// --- Zustand (verschlüsselt, im Actions-Cache) ---
const sk = await subtle.importKey("raw", crypto.hkdfSync("sha256", PW, "fargo-push", "state-v1", 32), "AES-GCM", false, ["encrypt", "decrypt"]);
let st = null;
try { const b = fs.readFileSync(STATE); st = JSON.parse(td.decode(await subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, sk, b.subarray(12)))); } catch (e) {}
const neuStart = !st;
st = st || { last: NOW - 10 * 60000, known: [], sent: {}, dead: [] };
const last = Math.max(st.last, NOW - 6 * 3600000);

// --- Zeit in Berlin ---
const FMT = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const lokal = ms => { const p = {}; for (const x of FMT.formatToParts(new Date(ms))) p[x.type] = x.value; return { date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute }; };
const wand = (date, min) => { const [y, m, dd] = date.split("-").map(Number); let g = Date.UTC(y, m - 1, dd, 0, min);
  for (let i = 0; i < 2; i++) { const p = lokal(g), [py, pm, pd] = p.date.split("-").map(Number); g = Date.UTC(y, m - 1, dd, 0, min) - (Date.UTC(py, pm - 1, pd, 0, p.min) - g); } return g; };
const addD = (s, n) => { const [y, m, dd] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const wd = s => new Date(s + "T00:00:00Z").getUTCDay(), diff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const mins = t => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
const jetzt = lokal(NOW), heute = jetzt.date;
const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const wann = s => s === heute ? "Heute" : s === addD(heute, 1) ? "Morgen" : `${WT[wd(s)]} ${+s.slice(8)}.${+s.slice(5, 7)}.`;
const name = id => (live("mitglieder").find(m => m.id === id) || {}).name || "";
// Beginnt ein Termin an diesem Tag? (wie trifft() in der App, nur der erste Tag mehrtägiger Termine)
function beginnt(t, s) {
  if (!t.datum) return false; const w = t.wdh || "nie";
  if (w === "nie") return s === t.datum;
  if (s < t.datum || (t.wbis && s > t.wbis)) return false;
  if (w === "woche") return wd(s) === wd(t.datum);
  if (w === "2woche") return wd(s) === wd(t.datum) && diff(t.datum, s) % 14 === 0;
  if (w === "monat") return s.slice(8) === t.datum.slice(8);
  if (w === "jahr") return s.slice(5) === t.datum.slice(5);
  return false;
}

// --- Meldungen sammeln ---
const OPT = { erin: "meine", todos: true, neu: true, abend: false, ruhe: true };
const geraete = live("geraete").filter(g => g.sub && g.sub.endpoint).map(g => ({ ...g, opt: { ...OPT, ...(g.opt || {}) } }));
const hash = s => crypto.createHash("sha256").update(s).digest("base64url").slice(0, 16);
const meldungen = [];
const melde = (g, key, title, body) => { if (st.sent[key]) return; st.sent[key] = NOW; meldungen.push({ g, title, body, tag: key }); };
const fuerMich = (g, wer) => g.opt.erin === "alle" || !wer || !wer.length || wer.includes(g.ich);
const ruhe = g => g.opt.ruhe && (jetzt.min >= 22 * 60 || jetzt.min < 7 * 60);
const termine = live("termine"), todos = live("todos");

// 1. Erinnerungen an Termine: alle, deren Zeitpunkt in (von, bis] liegt. Verspätet höchstens bis 1 Stunde nach Beginn.
function erinnerungen(von, bis, jetztMs) {
  const out = [];
  for (let i = -1; i <= 8; i++) {
    const s = addD(heute, i);
    for (const t of termine) {
      if (t.erin == null || t.erin === "" || !beginnt(t, s)) continue;
      const um = wand(s, (t.zeit ? mins(t.zeit) : 540) - +t.erin), start = t.zeit ? wand(s, mins(t.zeit)) : wand(addD(s, 1), 0);
      if (um <= von || um > bis || jetztMs > start + (t.zeit ? 3600000 : 0)) continue;
      for (const g of geraete) if (fuerMich(g, t.wer) && !st.sent[`e:${t.id}:${s}:${g.id}`])
        out.push({ g, um, key: `e:${t.id}:${s}:${g.id}`, title: "🔔 " + t.titel, body: [wann(s), t.zeit ? t.zeit + " Uhr" : "ganztägig", t.ort].filter(Boolean).join(" · ") });
    }
  }
  return out.sort((a, b) => a.um - b.um);
}
for (const e of erinnerungen(last, NOW, NOW)) melde(e.g, e.key, e.title, e.body);
// 2. Morgens um 7: fällige To-dos
for (const g of geraete) {
  if (!g.opt.todos || jetzt.min < 7 * 60 || jetzt.min >= 12 * 60 || st.sent[`t:${heute}:${g.id}`]) continue;
  const L = todos.filter(t => !t.erledigt && t.faellig && t.faellig <= heute && (!t.wer || t.wer === g.ich));
  if (L.length) melde(g, `t:${heute}:${g.id}`, `✅ Heute zu erledigen (${L.length})`, L.slice(0, 4).map(t => t.titel).join(", ") + (L.length > 4 ? ` und ${L.length - 4} weitere` : ""));
  else st.sent[`t:${heute}:${g.id}`] = NOW;
}
// 3. Abends um 19: was morgen ansteht
for (const g of geraete) {
  if (!g.opt.abend || jetzt.min < 19 * 60 || jetzt.min >= 22 * 60 || st.sent[`a:${heute}:${g.id}`]) continue;
  const m = addD(heute, 1), L = termine.filter(t => (beginnt(t, m) || (t.wdh === "nie" && t.bis && t.datum < m && t.bis >= m)) && fuerMich(g, t.wer)).sort((a, b) => (a.zeit || "").localeCompare(b.zeit || ""));
  if (L.length) melde(g, `a:${heute}:${g.id}`, "🌙 Morgen", L.slice(0, 5).map(t => (t.zeit ? t.zeit + " " : "") + t.titel).join(" · ") + (L.length > 5 ? ` (+${L.length - 5})` : ""));
  else st.sent[`a:${heute}:${g.id}`] = NOW;
}
// 4. Neue Einträge der anderen
const ids = [...termine.map(t => "T" + t.id), ...todos.map(t => "D" + t.id)], bekannt = new Set(st.known);
if (!neuStart) {
  const neuT = termine.filter(t => !bekannt.has("T" + t.id) && t.art !== "periode"), neuD = todos.filter(t => !bekannt.has("D" + t.id) && !t.erledigt);
  for (const g of geraete) {
    if (!g.opt.neu || ruhe(g)) continue;
    const T = neuT.filter(t => t.vonGeraet !== g.id && fuerMich(g, t.wer)), D = neuD.filter(t => t.vonGeraet !== g.id && (!t.wer || t.wer === g.ich));
    const von = x => name(x.vonWer) ? " von " + name(x.vonWer) : "";
    if (T.length + D.length > 4) { melde(g, `n:${NOW}:${g.id}`, `📅 ${T.length + D.length} neue Einträge`, [...T, ...D].slice(0, 4).map(x => x.titel).join(", ")); continue; }
    for (const t of T) melde(g, `nT:${t.id}:${g.id}`, `📅 Neuer Termin${von(t)}`, `${t.titel} · ${wann(t.datum)}${t.zeit ? " " + t.zeit : ""}`);
    for (const t of D) melde(g, `nD:${t.id}:${g.id}`, `✅ Neues To-do${von(t)}`, t.titel + (t.faellig ? " · bis " + wann(t.faellig) : ""));
  }
}
st.known = ids;

// --- Senden ---
let ok = 0, weg = 0, webpush = null;
async function sende(L) {
  if (!L.length) return;
  if (DRY) { for (const m of L) console.log(`→ ${m.g.name}: ${m.title} | ${m.body}`); return; }
  if (!webpush) { webpush = createRequire(process.env.WEBPUSH_DIR || import.meta.url)("web-push"); webpush.setVapidDetails("https://zellwerkapp.github.io/Fargo/", PUB, b64u(d)); }
  for (const m of L) {
    const h = hash(m.g.sub.endpoint);
    if (st.dead.includes(h)) continue;
    try { await webpush.sendNotification(m.g.sub, JSON.stringify({ title: m.title, body: m.body, tag: m.tag, url: "./" }), { TTL: 6 * 3600, urgency: "high" }); ok++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { st.dead.push(h); weg++; } else console.log("Senden fehlgeschlagen:", e.statusCode || e.message); }
  }
}
await sende(meldungen);
// GitHub startet diesen Ablauf oft nur alle 20-40 Minuten. Darum: auf Erinnerungen der nächsten 40 Minuten selbst warten.
const BIS = NOW + 40 * 60000, sleep = ms => new Promise(r => setTimeout(r, ms));
let geplant = erinnerungen(NOW, BIS, NOW), gewartet = 0;
if (geplant.length) console.log(`Warte auf ${geplant.length} Erinnerung(en) bis ${new Date(geplant.at(-1).um).toISOString()}.`);
while (geplant.length) {
  const z = geplant[0].um;
  if (!DRY) { await sleep(Math.max(0, z - Date.now())); gewartet = 1; }
  const jetzt2 = DRY ? z : Date.now(), faellig = geplant.filter(e => e.um <= jetzt2);
  geplant = geplant.filter(e => e.um > jetzt2);
  const L = []; for (const e of faellig) if (!st.sent[e.key]) { st.sent[e.key] = jetzt2; L.push({ g: e.g, title: e.title, body: e.body, tag: e.key }); }
  if (DRY) console.log("um " + new Date(z).toISOString() + ":");
  await sende(L); meldungen.push(...L);
}
const ENDE = DRY ? NOW : Date.now();
console.log(`${geraete.length} Gerät(e), ${meldungen.length} Meldung(en), ${ok} gesendet${weg ? `, ${weg} abgemeldet` : ""}.`);

// --- Zustand speichern ---
for (const [key, t] of Object.entries(st.sent)) if (t < NOW - 4 * 864e5) delete st.sent[key];
st.dead = st.dead.slice(-50); st.last = NOW;   // bereits Gesendetes merkt sich st.sent
fs.mkdirSync(DIR, { recursive: true });
const iv = crypto.randomBytes(12);
fs.writeFileSync(STATE, Buffer.concat([iv, Buffer.from(await subtle.encrypt({ name: "AES-GCM", iv }, sk, te.encode(JSON.stringify(st))))]));
