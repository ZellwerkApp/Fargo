// Fargo: abonnierte Kalender abrufen und verschlüsselt in extern.enc.json speichern.
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ICS = require("../ical.js");
const { subtle } = globalThis.crypto;
const te = new TextEncoder(), td = new TextDecoder();
const b64 = u8 => Buffer.from(u8).toString("base64");
const unb64 = s => new Uint8Array(Buffer.from(s, "base64"));

const PW = process.env.FARGO_PW;
if (!PW) { console.log("Secret FARGO_PW fehlt – Repository → Settings → Secrets and variables → Actions."); process.exit(0); }
if (!fs.existsSync("daten.enc.json")) { console.log("Noch keine Fargo-Daten."); process.exit(0); }

async function key(salt, iter) {
  const base = await subtle.importKey("raw", te.encode(PW), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey({ name: "PBKDF2", salt: unb64(salt), iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function lesen(datei) {
  const f = JSON.parse(fs.readFileSync(datei, "utf8"));
  const k = await key(f.salt, f.iter || 310000);
  try { return { f, k, inhalt: JSON.parse(td.decode(await subtle.decrypt({ name: "AES-GCM", iv: unb64(f.iv) }, k, unb64(f.ct)))) }; }
  catch (e) { console.log("FARGO_PW passt nicht zum Familien-Passwort in der App."); process.exit(1); }
}

const { f: df, k, inhalt } = await lesen("daten.enc.json");
const abos = (inhalt.db.abos || []).filter(a => !a.del && a.url);
const heute = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
const von = ICS.addD(heute, -60), bis = ICS.addD(heute, 400);

const events = [], status = [];
for (const a of abos) {
  const url = a.url.trim().replace(/^webcal:\/\//i, "https://");
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Fargo-Familienplaner" }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const txt = await r.text();
    if (!/BEGIN:VCALENDAR/i.test(txt)) throw new Error("Keine Kalenderdatei (.ics) unter dieser Adresse");
    const L = ICS.expand(ICS.parse(txt).events, von, bis);
    for (const e of L) events.push({ ...e, abo: a.id });
    status.push({ id: a.id, ok: true, n: L.length });
    console.log(`✓ ${a.name}: ${L.length} Termine`);
  } catch (e) {
    status.push({ id: a.id, ok: false, msg: String(e.message || e) });
    console.log(`✗ ${a.name}: ${e.message || e}`);
  }
}

const neu = { events, status };
if (fs.existsSync("extern.enc.json")) {
  try {
    const alt = (await lesen("extern.enc.json")).inhalt;
    if (JSON.stringify({ events: alt.events, status: alt.status }) === JSON.stringify(neu)) { console.log("Unverändert."); process.exit(0); }
  } catch (e) {}
} else if (!abos.length) { console.log("Keine Abos eingetragen."); process.exit(0); }

const iv = crypto.getRandomValues(new Uint8Array(12));
const ct = await subtle.encrypt({ name: "AES-GCM", iv }, k, te.encode(JSON.stringify({ stand: new Date().toISOString(), ...neu })));
fs.writeFileSync("extern.enc.json", JSON.stringify({ format: "fargo-enc", v: 1, kdf: "PBKDF2-SHA256", iter: df.iter || 310000, salt: df.salt, iv: b64(iv), ct: b64(new Uint8Array(ct)) }));
console.log(`Gespeichert: ${events.length} Termine aus ${abos.length} Kalender(n).`);
