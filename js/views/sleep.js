// Vy: Sömn – senaste natten, snitt, grafer och alla nätter
import { S, st } from "../store.js";
import { dk, h, addDk, fmtDate, fmtNum, fmtDur, avg, parseDk, hmToMin } from "../util.js";
import { sleepCalc, sleepNightKey, daySummary, range } from "../logic.js";
import { bars, compare } from "./stats.js";
import * as A from "../actions.js";

let period = 14;
let rerender = () => { };
export function setSleepRerender(fn) { rerender = fn; }

export function renderSleep(root) {
  root.innerHTML = "";
  const last = sleepNightKey();
  const nights = range(addDk(last, -(period - 1)), last).map(k => ({ k, s: st().days[k]?.sleep || null })).map(n => ({ ...n, c: sleepCalc(n.s) }));

  /* --- Senaste natten --- */
  const ln = st().days[last]?.sleep, lc = sleepCalc(ln);
  const top = h("div", { class: "card" }, h("h2", null, "Natten " + fmtDate(last) + " → " + fmtDate(addDk(last, 1))));
  if (!ln) {
    top.append(h("p", null, "Inte ifylld än."), h("button", { class: "bigbtn spit", onclick: () => A.sleepDiary(last) }, "😴 Fyll i hur du sov"));
  } else {
    const kids = [nightBar(ln, lc),
      h("div", { class: "stats" },
        stat(lc ? fmtDur(lc.tst) : "–", "sömn", lc && lc.tst < 360 ? "bad" : "good"),
        stat(fmtDur(ln.latency), "att somna", (ln.latency || 0) >= 60 ? "bad" : ""),
        stat(lc?.eff != null ? lc.eff + " %" : "–", "effektivitet", lc?.eff < 80 ? "bad" : "")),
      h("div", { class: "stats mt" },
        stat((ln.quality ?? "–") + "/5", "kvalitet"),
        stat(String(ln.wakings ?? "–"), "uppvaknanden"),
        stat((ln.nightReflux ?? "–") + "/5", "reflux i natt", (ln.nightReflux || 0) >= 3 ? "bad" : "")),
      ln.wokeBy?.length ? h("p", { class: "small mt" }, "Väcktes av: " + ln.wokeBy.join(", ")) : null,
      lc?.merged ? h("p", { class: "small" }, "ℹ️ Vaken-tiden räknas som att den inkluderar insomningen.") : null,
      h("button", { class: "bigbtn cancel", onclick: () => A.sleepDiary(last) }, "✏️ Ändra natten")];
    top.append(...kids.filter(Boolean));
  }
  root.append(top);

  /* --- Period --- */
  root.append(h("div", { class: "seg" }, ...[7, 14, 30, 90].map(p => h("button", { class: period === p ? "on" : "", onclick: () => { period = p; rerender(); } }, p + " nätter"))));
  const filled = nights.filter(n => n.s);
  if (!filled.length) { root.append(h("div", { class: "card" }, h("p", { class: "small" }, "Fyll i sömndagboken några morgnar så visas snitt och grafer här."))); return; }

  /* --- Snitt --- */
  root.append(h("div", { class: "card" }, h("h2", null, "Snitt – " + filled.length + " av " + period + " nätter ifyllda"),
    h("div", { class: "stats" },
      stat(fmtDur(avg(filled.map(n => n.c?.tst))), "sömn/natt"),
      stat(fmtDur(avg(filled.map(n => n.s.latency))), "att somna"),
      stat(fmtNum(avg(filled.map(n => n.c?.eff)), 0) + " %", "effektivitet")),
    h("div", { class: "stats mt" },
      stat(fmtNum(avg(filled.map(n => n.s.quality)), 1), "kvalitet (1–5)"),
      stat(fmtNum(avg(filled.map(n => n.s.wakings)), 1), "uppvaknanden"),
      stat(filled.filter(n => (n.s.latency || 0) >= 60).length + " st", "nätter ≥ 1 h att somna"))));

  /* --- Grafer --- */
  const short = k => parseDk(k).getDate() + "/" + (parseDk(k).getMonth() + 1);
  root.append(h("div", { class: "card" },
    h("h2", null, "Sömntid (timmar)"),
    h("div", { html: bars(nights.map(n => ({ label: n.k, short: short(n.k), v: n.c ? n.c.tst / 60 : null })), { ref: 7, refLabel: "7 h", fmt: v => fmtNum(v, 1), colorFn: d => d.v < 5 ? "#ef4444" : d.v < 6.5 ? "#f59e0b" : "#34d399" }) }),
    h("h2", { class: "mt" }, "Tid att somna (timmar)"),
    h("div", { html: bars(nights.map(n => ({ label: n.k, short: short(n.k), v: n.s ? (n.s.latency || 0) / 60 : null })), { ref: 0.5, refLabel: "30 min", fmt: v => fmtNum(v, 1), colorFn: d => d.v >= 1.5 ? "#ef4444" : d.v > 0.5 ? "#f59e0b" : "#34d399" }) }),
    h("h2", { class: "mt" }, "Sömnkvalitet (1–5)"),
    h("div", { html: bars(nights.map(n => ({ label: n.k, short: short(n.k), v: n.s?.quality ?? null })), { maxV: 5.5, colorFn: d => d.v <= 2 ? "#ef4444" : d.v === 3 ? "#f59e0b" : "#34d399" }) })));

  /* --- Vad stör --- */
  const woke = {}; filled.forEach(n => (n.s.wokeBy || []).forEach(w => woke[w] = (woke[w] || 0) + 1));
  const wl = Object.entries(woke).sort((a, b) => b[1] - a[1]);
  if (wl.length) root.append(h("div", { class: "card" }, h("h2", null, "Vad väcker dig"),
    ...wl.map(([w, n]) => h("div", { class: "hbar" }, h("span", null, w), h("div", { class: "hbarbg" }, h("i", { style: { width: (n / filled.length * 100) + "%" } })), h("b", null, n + " ggr")))));

  /* --- Samband --- */
  const days = nights.map(n => daySummary(n.k));
  const rows = [
    ["Tid att somna efter kväll med nikotin vs ren kväll", compare(days, d => d.eveClean === null ? null : !d.eveClean, d => d.sleep?.latency ?? null), fmtDur],
    ["Tid att somna med kaffe efter kaffestopp vs utan", compare(days, d => d.hasData ? d.lateCoffee > 0 : null, d => d.sleep?.latency ?? null), fmtDur],
    ["Tid att somna med mobil sista timmen vs utan", compare(days, d => d.sleep ? !!d.sleep.screen : null, d => d.sleep?.latency ?? null), fmtDur],
    ["Sömntid med reflux på kvällen (≥2) vs utan", compare(days, d => d.eve?.reflux == null ? null : d.eve.reflux >= 2, d => d.sc?.tst ?? null), fmtDur]
  ].filter(r => r[1].ny && r[1].nn);
  const sc = h("div", { class: "card" }, h("h2", null, "Vad påverkar din sömn?"));
  if (!rows.length) sc.append(h("p", { class: "small" }, "Jämförelser visas när det finns nätter både med och utan t.ex. kvällsnikotin, sent kaffe eller mobil före sänggåendet."));
  rows.forEach(([t, c, f]) => sc.append(h("div", { class: "ins" }, h("div", { class: "small" }, t),
    h("div", { class: "insv" }, h("span", { class: "insy" }, f(c.yes), h("small", null, " (" + c.ny + ")")), " vs ", h("span", { class: "insn good" }, f(c.no), h("small", null, " (" + c.nn + ")"))))));
  root.append(sc);

  /* --- Alla nätter --- */
  const list = h("div", { class: "card" }, h("h2", null, "Alla nätter"));
  nights.slice().reverse().forEach(n => list.append(h("div", { class: "nightrow" },
    h("div", null, h("b", null, fmtDate(n.k) + " → " + fmtDate(addDk(n.k, 1), false)),
      h("div", { class: "small" }, n.s ? (n.s.lightsOut || n.s.bed) + "–" + n.s.finalWake + " · somnade efter " + fmtDur(n.s.latency) + " · kvalitet " + (n.s.quality ?? "–") + "/5" : "Inte ifylld")),
    h("div", { class: "nr" }, n.c ? h("b", { class: n.c.tst < 360 ? "bad" : "good" }, fmtDur(n.c.tst)) : null,
      h("button", { class: "mini", onclick: () => A.sleepDiary(n.k) }, n.s ? "Ändra" : "Fyll i")))));
  root.append(list);
}

function stat(v, k, cls) { return h("div", { class: "stat " + (cls || "") }, h("div", { class: "v" }, v), h("div", { class: "k" }, k)); }

/** Tidslinje för en natt: i säng → släckt → somnade → vaknade → uppe */
function nightBar(s, c) {
  if (!c) return h("div");
  const t = v => { let m = hmToMin(v); if (m < 12 * 60) m += 1440; return m; };
  const bed = t(s.bed), lo = Math.max(bed, t(s.lightsOut || s.bed)), fw = t(s.finalWake), oob = Math.max(fw, t(s.outOfBed || s.finalWake));
  const asleep = Math.min(fw, lo + (c.merged ? Math.min(s.latency || 0, c.win) : (s.latency || 0)));
  const span = Math.max(1, oob - bed), pct = x => (x / span * 100) + "%";
  return h("div", { class: "nightbar" },
    h("div", { class: "nb" },
      h("i", { class: "nb-bed", style: { width: pct(lo - bed) } }),
      h("i", { class: "nb-lat", style: { width: pct(asleep - lo) } }),
      h("i", { class: "nb-sleep", style: { width: pct(fw - asleep) } }),
      h("i", { class: "nb-bed", style: { width: pct(oob - fw) } })),
    h("div", { class: "nblab" }, h("span", null, s.bed), h("span", null, "somnade " + c.asleepAt), h("span", null, s.outOfBed || s.finalWake)),
    h("div", { class: "small" }, "🟦 sömn (vaken " + fmtDur(s.waso || 0) + " under natten)  🟧 försökte somna  ⬛ i sängen vaken"));
}
