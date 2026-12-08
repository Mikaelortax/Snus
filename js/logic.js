// Beräkningar: zoner, timer, streak, påminnelser, sömn, statistik
import { S, st, save, eventsOn, eventsBetween, lastEvent, getDayOf, dayHasData } from "./store.js";
import { dk, mod, hmToMin, minToHm, addDays, addDk, parseDk, daysBetween, tsAt, avg, sum } from "./util.js";

/* ---------- Zoner ---------- */
export const ZONE_META = {
  morning: { name: "Förmiddag", color: "#f59e0b" },
  afternoon: { name: "Eftermiddag", color: "#3b82f6" },
  evening: { name: "Kvällszon 🌙", color: "#10b981" }
};
export function zoneBounds() {
  const z = S().zones;
  return { m: hmToMin(z.morningStart), a: hmToMin(z.afternoonStart), e: hmToMin(z.eveningStart) };
}
export function zoneAt(d = new Date()) {
  const { m, a, e } = zoneBounds(), x = mod(d);
  if (x >= m && x < a) return "morning";
  if (x >= a && x < e) return "afternoon";
  return "evening";
}
export function zoneRange(z) {
  const s = S().zones;
  return z === "morning" ? s.morningStart + "–" + s.afternoonStart
    : z === "afternoon" ? s.afternoonStart + "–" + s.eveningStart
      : s.eveningStart + "–" + s.morningStart;
}
export const product = id => S().products.find(p => p.id === id) || { id, name: id, mg: 0, color: "#888" };
/** Huvudsort för zonen (inte tillfälligt lager) */
export const zoneProduct = z => (z === "evening" ? S().products.find(p => p.mg === 0 && !p.caffeine) : null)
  || S().products.find(p => p.zone === z && !p.temp && p.mg > 0) || S().products.find(p => p.zone === z);
export const nicFree = () => S().products.find(p => p.mg === 0 && !p.caffeine);
export const caffeineProducts = () => S().products.filter(p => p.caffeine);
export const inStock = p => p.stockLeft == null || p.stockLeft > 0;
/** Tidsfönster för en sort, t.ex. 06:00–12:00 för Xtra Stark */
export function prodRange(p) {
  if (p.zone === "any") return "hela dygnet";
  const r = zoneRange(p.zone);
  return p.until ? r.split("–")[0] + "–" + p.until : r;
}
export function productAllowedNow(p, d = new Date()) {
  const z = zoneAt(d);
  if (p.mg > 0 && z === "evening") return false;
  if (p.until && (z !== p.zone || mod(d) >= hmToMin(p.until))) return false;
  return true;
}

/* ---------- Timer ---------- */
export function timer() { return st().timer; }
/** Nästa morgonstart (slut på kvällszonen) */
export function nextMorningTs(now = new Date()) {
  const m = S().zones.morningStart;
  return mod(now) < hmToMin(m) ? tsAt(dk(now), m) : tsAt(addDk(dk(now), 1), m);
}
/** När kvällszonen börjar idag – null om vi redan är i kvällszonen */
export function eveningStartTs(now = new Date()) {
  if (zoneAt(now) === "evening") return null;
  return tsAt(dk(now), S().zones.eveningStart);
}
export function startIn(min) {
  min = min || S().inMin;
  const n = Date.now(), ev = eveningStartTs();
  let end = n + min * 60000, capped = false;
  if (ev && end > ev) { end = ev; capped = true; } // nikotinet ska ut senast när kvällszonen börjar
  st().timer = { mode: "in", start: n, end, fired: false, min: Math.round((end - n) / 60000), capped }; save();
}
/** Blir nästa paus längre än till kvällszonen? Då är det dagens sista nikotinprilla. */
export function pauseReachesEvening(from = Date.now()) {
  const ev = eveningStartTs(new Date(from));
  return !ev || from + pauseNow() * 60000 >= ev; // ingen kvällsstart kvar = redan kvällszon
}
/** Pausen mellan nikotinprillor – ökar automatiskt steg för steg */
export function pauseNow(k = dk()) {
  const s = S(), base = s.pauseMin || 30, step = s.pauseStepMin || 0, every = Math.max(1, s.pauseStepDays || 7), max = s.pauseMaxMin || base;
  if (!step || !s.pauseStepStart) return base;
  const d = daysBetween(s.pauseStepStart, k);
  if (d < 0) return base;
  return Math.min(max, base + Math.floor(d / every) * step);
}
export function nextPauseStep(k = dk()) {
  const s = S(), cur = pauseNow(k), every = Math.max(1, s.pauseStepDays || 7);
  if (!s.pauseStepMin || !s.pauseStepStart || cur >= (s.pauseMaxMin || cur)) return null;
  const d = Math.max(0, daysBetween(s.pauseStepStart, k));
  const nextK = addDk(s.pauseStepStart, (Math.floor(d / every) + 1) * every);
  return { k: nextK, min: Math.min(s.pauseMaxMin, cur + s.pauseStepMin) };
}
export function startPause(from) {
  const n = from || Date.now(), ev = eveningStartTs(new Date(n));
  let end = n + pauseNow() * 60000, eod = false;
  if (!ev) { end = n; eod = true; }                         // redan kvällszon
  else if (end >= ev) { end = Math.max(n, ev); eod = true; } // pausen går över i kvällszon
  st().timer = { mode: "pause", start: n, end, fired: false, eod }; save();
}
export function stopTimer() { st().timer = null; save(); }
export function pauseLeftMs() {
  const t = timer(); return t && t.mode === "pause" && t.end > Date.now() ? t.end - Date.now() : 0;
}

/* ---------- Snus per dag ---------- */
export function snusDay(k) {
  const ev = eventsOn(k, "snus");
  const byP = {};
  ev.forEach(e => byP[e.p] = (byP[e.p] || 0) + 1);
  return { count: ev.length, mg: sum(ev.map(e => e.mg)), byP, events: ev };
}

/* ---------- Kvälls-streak ---------- */
// Kvällen för dag D = D kvällsstart → D+1 morgonstart.
export function eveningNicotine(k) {
  const { m, e } = zoneBounds();
  const from = tsAt(k, minToHm(e)), to = tsAt(addDk(k, 1), minToHm(m));
  return eventsBetween(from, to, "snus").filter(x => x.mg > 0).length;
}
/** Kvällen hade nikotin men bara som undantag */
export function eveningOnlyExc(k) {
  const { m, e } = zoneBounds();
  const ev = eventsBetween(tsAt(k, minToHm(e)), tsAt(addDk(k, 1), minToHm(m)), "snus").filter(x => x.mg > 0);
  return ev.length > 0 && ev.every(x => x.exc);
}
export function eveningStatus(k) { // true = ren, false = nikotin, null = ingen data
  if (!dayHasData(k) && !dayHasData(addDk(k, 1))) return null;
  return eveningNicotine(k) === 0;
}
export function streak() {
  const now = new Date(), { m, e } = zoneBounds();
  let k = mod(now) >= m ? addDk(dk(now), -1) : addDk(dk(now), -2);
  let n = 0;
  for (let i = 0; i < 1000; i++) {
    const s = eveningStatus(k);
    if (s === false && eveningOnlyExc(k)) { k = addDk(k, -1); continue; } // undantag: bryter inte, räknas inte
    if (s !== true) break;
    n++; k = addDk(k, -1);
  }
  let current = null;
  if (zoneAt(now) === "evening") {
    const evK = mod(now) >= e ? dk(now) : addDk(dk(now), -1);
    current = eveningNicotine(evK) === 0 ? true : eveningOnlyExc(evK) ? "exc" : false;
  }
  return { n, current };
}

/* ---------- Mediciner ---------- */
export const med = id => S().meds.find(m => m.id === id);
export function medScheduledOn(m, k) {
  if (m.kind !== "scheduled" || !m.active) return false;
  const d = daysBetween(m.startDate || k, k);
  if (d < 0) return false;
  return d % Math.max(1, m.everyDays || 1) === 0;
}
export function medTakenOn(id, k) { return eventsOn(k, "med").filter(e => e.med === id); }

/* ---------- Blodtryck ---------- */
export function bpNextDue() {
  const b = S().bp; if (!b.enabled) return null;
  const last = lastEvent("bp");
  if (!last) return b.startDate || dk();
  return addDk(dk(last.ts), Math.max(1, b.everyDays));
}
export function bpLevel(sys, dia) {
  if (sys >= 180 || dia >= 110) return "danger";
  if (sys >= 135 || dia >= 85) return "high";
  if (sys < 90 || dia < 60) return "low";
  return "ok";
}

/* ---------- Tider kring läggdags ---------- */
export function bedTs(now = new Date()) {
  // Nästa läggdags räknat från "dygnet" som börjar vid väckningstid
  const bed = hmToMin(S().bedTime), wake = hmToMin(S().wakeTime);
  const k = dk(now);
  let base = mod(now) < wake ? addDk(k, -1) : k; // efter midnatt men före väckning hör till gårdagen
  let t = tsAt(base, S().bedTime);
  if (bed < wake) t += 86400000; // läggdags efter midnatt
  return t;
}
export function mealStopTs(now = new Date()) { return bedTs(now) - S().mealStopHours * 3600000; }
export function coffeeStopTs(now = new Date()) {
  const wake = hmToMin(S().wakeTime);
  const base = mod(now) < wake ? addDk(dk(now), -1) : dk(now);
  return tsAt(base, S().coffeeStop);
}
/** Vilken natts sömndagbok ska fyllas i nu (natten som började dagen innan) */
export function sleepNightKey(now = new Date()) {
  return mod(now) < hmToMin("18:00") ? addDk(dk(now), -1) : dk(now);
}

/* ---------- Påminnelser / att göra ---------- */
export function dueItems(now = new Date()) {
  const k = dk(now), x = mod(now), out = [];
  const day = getDayOf(k);
  // Mediciner
  S().meds.forEach(m => {
    if (!medScheduledOn(m, k)) return;
    const taken = medTakenOn(m.id, k).length;
    (m.times || []).forEach((t, i) => {
      if (x >= hmToMin(t) && taken <= i) out.push({ key: "med:" + m.id + ":" + i, kind: "med", id: m.id, icon: "💊", title: m.name + (m.dose ? " " + m.dose : ""), body: "Planerad " + t + (m.note ? " · " + m.note : "") });
    });
  });
  // Blodtryck
  const due = bpNextDue();
  if (due && due <= k && x >= hmToMin(S().bp.time)) out.push({ key: "bp:" + k, kind: "bp", icon: "🩺", title: "Mät blodtrycket", body: "Var " + S().bp.everyDays + ":e dag · sitt still 5 min först" });
  // Sömndagbok på morgonen
  const nk = sleepNightKey(now);
  if (x >= hmToMin(S().wakeTime) && x < hmToMin("18:00") && !getDayOf(nk).sleep) out.push({ key: "sleep:" + nk, kind: "sleep", icon: "😴", title: "Fyll i sömndagboken", body: "Hur sov du i natt?" });
  // Kvällsavstämning 30 min före läggdags
  const bt = bedTs(now);
  const evK = dk(bt - 6 * 3600000);
  if (now.getTime() >= bt - 30 * 60000 && now.getTime() < bt + 3 * 3600000 && !getDayOf(evK).eve) out.push({ key: "eve:" + evK, kind: "eve", icon: "🌙", title: "Kvällsavstämning", body: "Reflux, mående och checklista innan du sover" });
  return out.filter(it => !day.dismissed[it.key]);
}

/* ---------- Sömnberäkning ---------- */
export function sleepCalc(s) {
  if (!s) return null;
  const n = v => { const m = hmToMin(v); return m == null ? null : m; };
  let bed = n(s.bed), lo = n(s.lightsOut), fw = n(s.finalWake), oob = n(s.outOfBed);
  if (bed == null || fw == null) return null;
  if (bed < 12 * 60) bed += 1440;
  if (lo == null) lo = bed; else { if (lo < 12 * 60) lo += 1440; if (lo < bed) lo = bed; }
  fw += 1440; if (oob == null) oob = fw; else { oob += 1440; if (oob < fw) oob = fw; }
  const tib = oob - bed;
  const win = Math.max(0, fw - lo);          // från släckt till slutligt uppvaknande
  const lat = s.latency || 0, waso = s.waso || 0;
  let tst = win - lat - waso, merged = false;
  if (tst < 0) {
    // Troligen räknades insomningen in i "vaken under natten" – använd den största av dem
    merged = true;
    tst = Math.max(0, win - Math.max(lat, waso));
  }
  return { tib, tst, eff: tib > 0 ? Math.round(tst / tib * 100) : null, asleepAt: minToHm(lo + Math.min(lat, win)), win, merged, lo, fw };
}
/** Text som beskriver natten, t.ex. "Somnade ca 04:30 · sov ca 2 h 20 min" */
export function sleepText(s) {
  const c = sleepCalc(s); if (!c) return "";
  const h = Math.floor(c.tst / 60), m = c.tst % 60;
  return "Somnade ca " + c.asleepAt + " · sov ca " + (h ? h + " h " : "") + m + " min · " + (c.eff ?? "–") + " % av tiden i sängen";
}

/* ---------- Dagsammanfattning (statistik/rapport) ---------- */
export function daySummary(k) {
  const sn = snusDay(k);
  const day = st().days[k] || {};
  const sleep = day.sleep || null, sc = sleepCalc(sleep);
  const sym = eventsOn(k, "sym"), hives = eventsOn(k, "hives"), bp = eventsOn(k, "bp"), food = eventsOn(k, "food"), meds = eventsOn(k, "med"), crav = eventsOn(k, "craving");
  const ms = mealStopTs(new Date(tsAt(k, "12:00"))), cs = coffeeStopTs(new Date(tsAt(k, "12:00")));
  const lateFood = food.filter(f => f.ts >= ms && (f.cat === "meal" || f.cat === "snack" || (f.items || []).some(i => ["Kaffe", "Kolsyrat", "Alkohol", "Juice/citrus", "Energidryck"].includes(i))));
  const caf = eventsOn(k, "snus").filter(e => product(e.p).caffeine);
  const lateCoffee = food.filter(f => f.ts >= cs && (f.items || []).includes("Kaffe")).concat(caf.filter(e => e.ts >= cs));
  // ta även med mat/dryck efter midnatt (innan läggdags efter midnatt)
  const reflux = Math.max(day.eve?.reflux ?? -1, sleep?.nightReflux ?? -1, ...sym.filter(s => s.kind !== "other").map(s => s.sev ?? -1));
  return {
    k, snus: sn, eveNic: eveningNicotine(k), eveClean: eveningStatus(k), eveExc: eveningOnlyExc(k),
    lateFoodExc: lateFood.filter(f => f.exc).length, lateCoffeeExc: lateCoffee.filter(f => f.exc).length,
    sleep, sc, eve: day.eve || null, checks: day.checks || {},
    sym, hives, bp, food, meds, crav, lateFood: lateFood.length, lateCoffee: lateCoffee.length,
    coffee: food.filter(f => (f.items || []).includes("Kaffe")).length + caf.length,
    reflux: reflux >= 0 ? reflux : null,
    hasData: dayHasData(k)
  };
}
export function range(fromK, toK) {
  const out = []; let k = fromK;
  while (k <= toK) { out.push(k); k = addDk(k, 1); }
  return out;
}
export { avg, sum, addDays, parseDk };

/* ---------- UAS7 (urtikaria-aktivitet) ---------- */
// Dagligt UAS = kvaddlar (0–3) + klåda (0–3). UAS7 = summa 7 dagar (0–42).
export function uasDay(k) {
  const e = st().days[k]?.eve;
  if (!e || e.uasW == null || e.uasI == null) return null;
  return e.uasW + e.uasI;
}
export function uas7(endK) {
  let s = 0, n = 0;
  for (let i = 0; i < 7; i++) { const v = uasDay(addDk(endK, -i)); if (v != null) { s += v; n++; } }
  return n ? { score: s, days: n, est: n < 7 ? Math.round(s / n * 7) : s } : null;
}
export function uasLabel(score) {
  if (score == null) return "–";
  if (score === 0) return "utslagsfri";
  if (score <= 6) return "välkontrollerad";
  if (score <= 15) return "lindrig";
  if (score <= 27) return "måttlig";
  return "svår";
}

/* ---------- Nyckeltal för en period (rapport + trender) ---------- */
export function metrics(fromK, toK) {
  const ks = range(fromK, toK), days = ks.map(daySummary), n = ks.length;
  const used = days.filter(d => d.hasData);
  const perWeek = c => used.length ? c / used.length * 7 : null;
  const sleeps = days.filter(d => d.sleep);
  const bp = days.flatMap(d => d.bp), sym = days.flatMap(d => d.sym), hv = days.flatMap(d => d.hives), meds = days.flatMap(d => d.meds);
  const refluxDays = used.filter(d => (d.eve?.reflux || 0) > 0 || d.sym.some(s => s.kind !== "other" && s.kind !== "back")).length;
  const refluxNights = sleeps.filter(d => (d.sleep.nightReflux || 0) > 0 || (d.sleep.wokeBy || []).some(w => /Reflux|Bröst/.test(w))).length;
  const alarm = days.filter(d => d.eve?.alarm?.length).map(d => ({ k: d.k, list: d.eve.alarm }));
  const wokeBy = {}; sleeps.forEach(d => (d.sleep.wokeBy || []).forEach(w => wokeBy[w] = (wokeBy[w] || 0) + 1));
  const areas = {}; hv.forEach(x => (x.areas || []).forEach(a => areas[a] = (areas[a] || 0) + 1));
  const trig = {}; hv.forEach(x => (x.trigger || []).forEach(a => trig[a] = (trig[a] || 0) + 1));
  const uasVals = ks.map(uasDay).filter(v => v != null);
  const adherence = S().meds.filter(m => m.kind === "scheduled").map(m => {
    const sch = days.filter(d => d.k <= dk() && medScheduledOn(m, d.k));
    return { m, sched: sch.length, taken: sch.filter(d => d.meds.some(e => e.med === m.id)).length };
  });
  const prn = S().meds.filter(m => m.kind === "prn").map(m => ({ m, n: meds.filter(e => e.med === m.id).length }));
  const eveKnown = days.filter(d => d.eveClean !== null && d.k < dk());
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + " (" + v + ")").join(", ");
  return {
    n, used: used.length, days,
    mg: avg(used.map(d => d.snus.mg)), cnt: avg(used.map(d => d.snus.count)),
    cleanEves: eveKnown.filter(d => d.eveClean).length, eves: eveKnown.length, excEves: eveKnown.filter(d => d.eveExc).length,
    lateFoodDays: used.filter(d => d.lateFood).length, lateFoodExcDays: used.filter(d => d.lateFood && d.lateFood === d.lateFoodExc).length,
    lateCoffeeDays: used.filter(d => d.lateCoffee).length, lateCoffeeExcDays: used.filter(d => d.lateCoffee && d.lateCoffee === d.lateCoffeeExc).length,
    sleepN: sleeps.length, latency: avg(sleeps.map(d => d.sleep.latency)), tst: avg(sleeps.map(d => d.sc?.tst)),
    eff: avg(sleeps.map(d => d.sc?.eff)), quality: avg(sleeps.map(d => d.sleep.quality)), wakings: avg(sleeps.map(d => d.sleep.wakings)),
    wokeTop: top(wokeBy), lateSleep: sleeps.filter(d => (d.sleep.latency || 0) >= 60).length,
    refluxDays, refluxNights, refluxPerWeek: perWeek(refluxDays), symN: sym.length, symSev: avg(sym.map(s => s.sev)),
    refluxEve: avg(used.map(d => d.eve?.reflux)), alarm,
    bpN: bp.length, sys: avg(bp.map(b => b.sys)), dia: avg(bp.map(b => b.dia)), pulse: avg(bp.map(b => b.pulse)),
    bpMax: bp.length ? bp.reduce((a, b) => b.sys > a.sys ? b : a) : null, bpHigh: bp.filter(b => b.sys >= 135 || b.dia >= 85).length, bp,
    hivesN: hv.length, hivesPerWeek: perWeek(hv.length), areasTop: top(areas), trigTop: top(trig), hv,
    uasAvgDay: avg(uasVals), uasDays: uasVals.length, uas7: uas7(toK), uasWeekly: avg(uasVals) != null ? avg(uasVals) * 7 : null,
    adherence, prn, sym, meds
  };
}
