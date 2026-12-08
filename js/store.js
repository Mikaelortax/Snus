// Datalager: allt sparas i localStorage under en nyckel.
import { dk, uid, parseDk } from "./util.js";

const KEY = "snk2";
const TODAY = dk();

export const DEFAULT_SETTINGS = {
  oldLevelMg: 222,
  inMin: 35,
  pauseMin: 30,          // paus mellan nikotinprillor vid start
  pauseStepMin: 10,      // ökning per steg
  pauseStepDays: 7,      // hur ofta pausen ökar
  pauseMaxMin: 120,      // högsta paus
  pauseStepStart: TODAY, // när ökningen började
  zones: { morningStart: "06:00", afternoonStart: "13:00", eveningStart: "20:30" },
  products: [
    { id: "xtra", name: "Knox Xtra Stark", mg: 17.1, zone: "morning", max: 4, color: "#f97316", until: "12:00", inMin: 25, stockLeft: 168, perCan: 24, temp: true },
    { id: "knox", name: "General White", mg: 8, zone: "morning", max: 6, color: "#f59e0b" },
    { id: "ld", name: "General White", mg: 8, zone: "afternoon", max: 4, color: "#3b82f6" },
    { id: "zero", name: "Nikotinfritt (0 mg)", mg: 0, zone: "any", max: null, color: "#10b981" },
    { id: "cafero", name: "Cafero (koffein)", mg: 0, caffeine: 80, zone: "any", max: null, color: "#b45309" }
  ],
  wakeTime: "07:00",
  bedTime: "00:00",
  coffeeStop: "14:00",
  mealStopHours: 3,
  meds: [
    { id: "omep", name: "Omeprazol", dose: "", kind: "scheduled", times: ["07:00"], everyDays: 1, startDate: TODAY, note: "30 min före frukost", active: true },
    { id: "deslo", name: "Desloratadin", dose: "", kind: "scheduled", times: ["07:30"], everyDays: 1, startDate: TODAY, note: "Mot utslagen", active: true },
    { id: "novalucol", name: "Novalucol", dose: "", kind: "prn", times: [], everyDays: 1, startDate: TODAY, note: "Syraneutraliserande vid smärta", active: true },
    { id: "galieve", name: "Galieve", dose: "", kind: "prn", times: [], everyDays: 1, startDate: TODAY, note: "Lägger ett lock – bra inför natten", active: true },
    { id: "alvedon", name: "Alvedon", dose: "", kind: "prn", times: [], everyDays: 1, startDate: TODAY, note: "Paracetamol – ALDRIG Ipren/Treo/NSAID (ASA-allergi)", active: true }
  ],
  bp: { enabled: true, everyDays: 2, time: "08:00", startDate: TODAY },
  checks: [
    { id: "pocket", text: "Dosan ligger INTE i byxfickan idag" },
    { id: "nofood", text: "Ingen mat, kaffe eller kolsyra 2–3 tim före sänggående" },
    { id: "night", text: "Kvällsskydd klart (Galieve vid behov + höjd huvudända)" }
  ],
  phase: { name: "Månad 1", start: TODAY },
  planNotes: "",
  allergies: "Acetylsalicylsyra (ASA) och citronsyra – tål inte Ipren, Treo eller annan NSAID",
  wakeLock: false,
  tipSnoozeUntil: null
};

let state = null;

function blank() {
  return {
    v: 2,
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    events: [],      // {id, ts, t, ...}
    days: {},        // {checks:{}, eve:{}, sleep:{}, notified:{}, dismissed:{}}
    timer: null,     // {mode, start, end, fired}
    followup: null,  // {symId, due}
    phases: [{ name: "Månad 1", start: TODAY }]
  };
}

export function load() {
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch (e) { state = null; }
  if (!state || state.v !== 2) { state = blank(); migrateV1(); save(); }
  // Fyll på nya standardinställningar om de saknas
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) if (state.settings[k] === undefined) state.settings[k] = JSON.parse(JSON.stringify(v));
  state.phases = state.phases || [];
  // Byte till General White Portion (8 mg) för både förmiddag och eftermiddag + blandat nikotinfritt
  if (!state.gwMigrated) {
    const P = id => state.settings.products.find(p => p.id === id);
    if (P("knox")) Object.assign(P("knox"), { name: "General White", mg: 8 });
    if (P("ld")) Object.assign(P("ld"), { name: "General White", mg: 8 });
    if (P("zero")) P("zero").name = "Nikotinfritt (0 mg)";
    state.events.forEach(e => { if (e.t === "snus" && (e.p === "knox" || e.p === "ld")) e.mg = 8; });
    state.gwMigrated = true; save();
  }
  // Nikotinfritt gäller hela dygnet (bara nikotinet har regler)
  if (!state.nicFreeAny) {
    const z = state.settings.products.find(p => p.id === "zero");
    if (z) z.zone = "any";
    state.nicFreeAny = true; save();
  }
  // Cafero – nikotinfri men med koffein (följer kaffestoppet)
  if (!state.caferoAdded) {
    if (!state.settings.products.find(p => p.id === "cafero")) state.settings.products.push({ id: "cafero", name: "Cafero (koffein)", mg: 0, caffeine: 80, zone: "any", max: null, color: "#b45309" });
    state.caferoAdded = true; save();
  }
  // Lägg till tillfälligt lager Knox Xtra Stark en gång
  if (!state.xtraAdded) {
    if (!state.settings.products.find(p => p.id === "xtra")) state.settings.products.unshift(JSON.parse(JSON.stringify(DEFAULT_SETTINGS.products[0])));
    state.xtraAdded = true; save();
  }
  return state;
}

/** Flyttar över data från första versionen (sk_day_* och sk_timer) */
function migrateV1() {
  const prodMg = { knox: 11, ld: 7.2, zero: 0 };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k.indexOf("sk_day_") !== 0) continue;
      const date = k.slice(7);
      const d = JSON.parse(localStorage.getItem(k) || "{}");
      (d.log || []).forEach(l => state.events.push({ id: uid(), ts: l.ts, t: "snus", p: l.p, mg: prodMg[l.p] ?? 0 }));
      if (d.checks) {
        const day = getDayOf(date);
        day.checks = { pocket: !!d.checks.pocket, nofood: !!d.checks.nofood, night: !!d.checks.night };
        if (d.checks.omep) {
          const ts = parseDk(date).getTime() + 7 * 3600000;
          state.events.push({ id: uid(), ts, t: "med", med: "omep", name: "Omeprazol" });
        }
      }
    }
    const t = JSON.parse(localStorage.getItem("sk_timer") || "null");
    if (t) state.timer = { mode: t.mode === "in" ? "in" : "pause", start: t.start, end: t.end, fired: t.fired };
  } catch (e) { }
  sortEvents();
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { alert("Kunde inte spara – lagringen kan vara full. Gör en backup under Inställningar."); }
}

export const S = () => state.settings;
export const st = () => state;

function sortEvents() { state.events.sort((a, b) => a.ts - b.ts); }

export function addEvent(e) {
  const ev = Object.assign({ id: uid(), ts: Date.now() }, e);
  if (ev.t === "snus") { const p = state.settings.products.find(q => q.id === ev.p); if (p && p.stockLeft != null) p.stockLeft = Math.max(0, p.stockLeft - 1); }
  state.events.push(ev); sortEvents(); save();
  return ev;
}
export function updEvent(id, patch) {
  const e = state.events.find(x => x.id === id);
  if (e) { Object.assign(e, patch); sortEvents(); save(); }
  return e;
}
export function delEvent(id) {
  const e = state.events.find(x => x.id === id);
  if (e && e.t === "snus") { const p = state.settings.products.find(q => q.id === e.p); if (p && p.stockLeft != null) p.stockLeft++; }
  state.events = state.events.filter(x => x.id !== id); save();
}
export function getEvent(id) { return state.events.find(x => x.id === id); }

/** Händelser mellan två tidsstämplar [from, to) */
export function eventsBetween(from, to, type) {
  return state.events.filter(e => e.ts >= from && e.ts < to && (!type || e.t === type));
}
/** Händelser en kalenderdag */
export function eventsOn(k, type) {
  const from = parseDk(k).getTime();
  const to = new Date(parseDk(k)).setDate(parseDk(k).getDate() + 1);
  return eventsBetween(from, to, type);
}
export function lastEvent(type, filter) {
  for (let i = state.events.length - 1; i >= 0; i--) {
    const e = state.events[i];
    if (e.t === type && (!filter || filter(e))) return e;
  }
  return null;
}

export function getDayOf(k) {
  if (!state.days[k]) state.days[k] = { checks: {}, notified: {}, dismissed: {} };
  const d = state.days[k];
  d.checks = d.checks || {}; d.notified = d.notified || {}; d.dismissed = d.dismissed || {};
  return d;
}
export function hasDay(k) { return !!state.days[k]; }
export function dayHasData(k) {
  return hasDay(k) || eventsOn(k).length > 0;
}

export function exportJSON() { return JSON.stringify(state, null, 1); }
export function importJSON(txt) {
  const d = JSON.parse(txt);
  if (!d || d.v !== 2 || !Array.isArray(d.events)) throw new Error("Fel format");
  state = d; save();
}
export function resetAll() { state = blank(); save(); }
