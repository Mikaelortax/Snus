// Små hjälpfunktioner för tid, datum, formattering och DOM
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
export const pad = n => String(n).padStart(2, "0");

/** Datumnyckel YYYY-MM-DD i lokal tid */
export function dk(d = new Date()) {
  d = new Date(d);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
/** Datumnyckel → Date (lokal midnatt) */
export function parseDk(k) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function addDk(k, n) { return dk(addDays(parseDk(k), n)); }
export function daysBetween(a, b) { // b - a i hela dagar (nycklar)
  return Math.round((parseDk(b) - parseDk(a)) / 86400000);
}
export function mod(d = new Date()) { d = new Date(d); return d.getHours() * 60 + d.getMinutes(); }
export function hm(ts) { const d = new Date(ts); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
export function hmToMin(s) { if (!s) return null; const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); }
export function minToHm(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
/** Tidsstämpel för HH:MM på given dag */
export function tsAt(k, hhmm) { const d = parseDk(k); const m = hmToMin(hhmm); d.setMinutes(m); return d.getTime(); }

const WD = ["sön", "mån", "tis", "ons", "tor", "fre", "lör"];
const MO = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
export function fmtDate(k, withWd = true) {
  const d = parseDk(k);
  return (withWd ? WD[d.getDay()] + " " : "") + d.getDate() + " " + MO[d.getMonth()];
}
export function fmtNum(x, dec = 1) {
  if (x == null || isNaN(x)) return "–";
  const f = Math.pow(10, dec);
  return (Math.round(x * f) / f).toString().replace(".", ",");
}
export function fmtDur(min) {
  if (min == null || isNaN(min)) return "–";
  min = Math.round(min);
  const neg = min < 0; min = Math.abs(min);
  const h = Math.floor(min / 60), m = min % 60;
  const s = h ? (h + " h" + (m ? " " + m + " min" : "")) : (m + " min");
  return neg ? "-" + s : s;
}
export function toLocalInput(ts) { // för <input type=datetime-local>
  const d = new Date(ts);
  return dk(d) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
}
export function fromLocalInput(v) { return v ? new Date(v).getTime() : Date.now(); }

export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
export function avg(arr) { const a = arr.filter(x => x != null && !isNaN(x)); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; }
export function sum(arr) { return arr.reduce((s, x) => s + (x || 0), 0); }

/** Minimal DOM-byggare: h("div", {class:"x", onclick:fn}, "text", child) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else if (k === "style" && typeof v === "object") { for (const [sk, sv] of Object.entries(v)) sk.startsWith("--") ? el.style.setProperty(sk, sv) : (el.style[sk] = sv); }
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(c)); }
  return el;
}
