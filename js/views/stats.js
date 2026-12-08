// Vy: Statistik & insikter
import { S, st } from "../store.js";
import { dk, h, addDk, fmtNum, fmtDur, avg, sum, parseDk } from "../util.js";
import { daySummary, range, streak, medScheduledOn, product } from "../logic.js";

let period = 14;
let rerender = () => { };
export function setStatsRerender(fn) { rerender = fn; }

/** Enkelt stapeldiagram som SVG */
export function bars(data, { ref = null, refLabel = "", height = 120, fmt = v => fmtNum(v, 0), colorFn = null, maxV = null } = {}) {
  const W = 340, H = height, pad = 18, n = data.length;
  const vals = data.map(d => d.v ?? 0);
  const max = maxV || Math.max(1, ...vals, ref || 0) * 1.1;
  const bw = (W - 8) / n;
  let s = `<svg viewBox="0 0 ${W} ${H + pad}" class="chart" preserveAspectRatio="none">`;
  data.forEach((d, i) => {
    if (d.v == null) { s += `<rect x="${4 + i * bw + bw * .15}" y="${H - 2}" width="${bw * .7}" height="2" fill="#2a2f3a"/>`; return; }
    const bh = Math.max(1.5, d.v / max * (H - 6));
    const c = colorFn ? colorFn(d) : "var(--accent)";
    s += `<rect x="${4 + i * bw + bw * .15}" y="${H - bh}" width="${bw * .7}" height="${bh}" rx="2" fill="${c}"><title>${d.label}: ${fmt(d.v)}</title></rect>`;
  });
  if (ref) { const y = H - ref / max * (H - 6); s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#ef4444" stroke-dasharray="4 4" stroke-width="1"/><text x="${W - 2}" y="${y - 3}" text-anchor="end" font-size="9" fill="#ef4444">${refLabel}</text>`; }
  const step = Math.ceil(n / 7);
  data.forEach((d, i) => { if (i % step === 0 || i === n - 1) s += `<text x="${4 + i * bw + bw / 2}" y="${H + 13}" text-anchor="middle" font-size="9" fill="#8b93a5">${d.short}</text>`; });
  return s + "</svg>";
}

export function renderStats(root) {
  root.innerHTML = "";
  const to = dk(), from = addDk(to, -(period - 1));
  const days = range(from, to).map(daySummary);
  const used = days.filter(d => d.hasData);
  const short = k => parseDk(k).getDate() + "/" + (parseDk(k).getMonth() + 1);

  root.append(h("div", { class: "seg" }, ...[7, 14, 30, 90].map(p => h("button", { class: period === p ? "on" : "", onclick: () => { period = p; rerender(); } }, p + " d"))));

  if (!used.length) { root.append(h("div", { class: "card" }, h("p", null, "Ingen data än för perioden. Logga några dagar så fylls statistiken på."))); return; }

  /* --- Nyckeltal --- */
  const snusDays = used.filter(d => d.snus.count || st().days[d.k]);
  const avgMg = avg(snusDays.map(d => d.snus.mg)), avgCnt = avg(snusDays.map(d => d.snus.count));
  const eveKnown = days.filter(d => d.eveClean !== null && d.k < dk());
  const clean = eveKnown.filter(d => d.eveClean).length;
  const sleeps = days.filter(d => d.sleep);
  const lat = avg(sleeps.map(d => d.sleep.latency)), tst = avg(sleeps.map(d => d.sc?.tst));
  const crav = days.flatMap(d => d.crav), cravOk = crav.filter(c => c.ok === true).length;
  const bpAll = days.flatMap(d => d.bp);
  const hivesAll = days.flatMap(d => d.hives);
  const st_ = streak();
  const kpi = (v, k, cls) => h("div", { class: "stat " + (cls || "") }, h("div", { class: "v" }, v), h("div", { class: "k" }, k));
  root.append(h("div", { class: "card" }, h("h2", null, "Nyckeltal – " + period + " dagar"),
    h("div", { class: "stats" },
      kpi(fmtNum(avgMg, 0), "mg nikotin/dag"),
      kpi(fmtNum(avgCnt, 1), "prillor/dag"),
      kpi(avgMg != null ? Math.round((1 - avgMg / S().oldLevelMg) * 100) + "%" : "–", "mindre än förr", "good"),
      kpi(clean + "/" + eveKnown.length, "rena kvällar", "good"),
      kpi(st_.n + " d", "streak nu", "good"),
      kpi(cravOk + "/" + crav.length, "sug klarade"),
      kpi(lat != null ? fmtDur(lat) : "–", "snitt somna"),
      kpi(tst != null ? fmtDur(tst) : "–", "snitt sömn"),
      kpi(bpAll.length ? Math.round(avg(bpAll.map(b => b.sys))) + "/" + Math.round(avg(bpAll.map(b => b.dia))) : "–", "snitt blodtryck")),
    h("div", { class: "small mt" }, "Utslag: " + hivesAll.length + " episoder · Symtom: " + days.flatMap(d => d.sym).length + " · Kaffe: " + sum(days.map(d => d.coffee)) + " st")));

  /* --- Nikotin per dag --- */
  root.append(h("div", { class: "card" }, h("h2", null, "Nikotin mg/dag"),
    h("div", { html: bars(days.map(d => ({ label: d.k, short: short(d.k), v: d.hasData ? d.snus.mg : null })), { ref: S().oldLevelMg, refLabel: "gamla nivån " + S().oldLevelMg, colorFn: d => d.v > 150 ? "#ef4444" : d.v > 80 ? "#f59e0b" : "#34d399" }) })));

  /* --- Kvällskalender --- */
  const cal = h("div", { class: "cal" });
  days.forEach(d => cal.append(h("div", { class: "cell " + (d.eveClean === true ? "g" : d.eveExc ? "y" : d.eveClean === false ? "r" : "n"), title: d.k }, String(parseDk(d.k).getDate()))));
  root.append(h("div", { class: "card" }, h("h2", null, "Kvällar utan nikotin"), cal,
    h("div", { class: "small mt" }, "🟩 ren kväll  🟨 undantag  🟥 nikotin efter " + S().zones.eveningStart + "  ⬛ ingen data")));

  /* --- Sömn --- */
  root.append(h("div", { class: "card" }, h("h2", null, "Tid att somna (min)"),
    h("div", { html: bars(days.map(d => ({ label: d.k, short: short(d.k), v: d.sleep ? d.sleep.latency : null })), { ref: 30, refLabel: "30 min", colorFn: d => d.v > 90 ? "#ef4444" : d.v > 30 ? "#f59e0b" : "#34d399" }) }),
    h("h2", { class: "mt" }, "Sömntid (h)"),
    h("div", { html: bars(days.map(d => ({ label: d.k, short: short(d.k), v: d.sc ? d.sc.tst / 60 : null })), { ref: 7, refLabel: "7 h", fmt: v => fmtNum(v, 1), colorFn: d => d.v < 5 ? "#ef4444" : d.v < 6.5 ? "#f59e0b" : "#34d399" }) })));

  /* --- Reflux --- */
  root.append(h("div", { class: "card" }, h("h2", null, "Reflux (högsta 0–5 per dag/natt)"),
    h("div", { html: bars(days.map(d => ({ label: d.k, short: short(d.k), v: d.reflux })), { maxV: 5.5, colorFn: d => d.v >= 4 ? "#ef4444" : d.v >= 2 ? "#f59e0b" : "#34d399" }) })));

  /* --- Blodtryck --- */
  if (bpAll.length) {
    const pts = bpAll.slice(-30);
    const W = 340, H = 140, lo = 50, hi = Math.max(190, ...pts.map(p => p.sys + 10));
    const y = v => H - (v - lo) / (hi - lo) * H, x = i => 10 + i * (W - 20) / Math.max(1, pts.length - 1);
    let s = `<svg viewBox="0 0 ${W} ${H + 10}" class="chart">`;
    [[135, "135"], [85, "85"]].forEach(([v, l]) => s += `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#ef4444" stroke-dasharray="4 4" stroke-width="1"/><text x="${W - 2}" y="${y(v) - 3}" text-anchor="end" font-size="9" fill="#ef4444">${l}</text>`);
    s += `<polyline fill="none" stroke="#f59e0b" stroke-width="2" points="${pts.map((p, i) => x(i) + "," + y(p.sys)).join(" ")}"/>`;
    s += `<polyline fill="none" stroke="#3b82f6" stroke-width="2" points="${pts.map((p, i) => x(i) + "," + y(p.dia)).join(" ")}"/>`;
    pts.forEach((p, i) => s += `<circle cx="${x(i)}" cy="${y(p.sys)}" r="3" fill="#f59e0b"/><circle cx="${x(i)}" cy="${y(p.dia)}" r="3" fill="#3b82f6"/>`);
    s += "</svg>";
    root.append(h("div", { class: "card" }, h("h2", null, "Blodtryck (senaste " + pts.length + " mätningar)"), h("div", { html: s }),
      h("div", { class: "small" }, "🟧 övre  🟦 nedre · streckat = hemmagräns 135/85")));
  }

  /* --- Utslag --- */
  root.append(h("div", { class: "card" }, h("h2", null, "Utslag (episoder/dag)"),
    h("div", { html: bars(days.map(d => ({ label: d.k, short: short(d.k), v: d.hasData ? d.hives.length : null })), { colorFn: () => "#ef4444" }) })));

  /* --- UAS --- */
  root.append(h("div", { class: "card" }, h("h2", null, "Utslag – UAS per dag (0–6)"),
    h("div", { html: bars(days.map(d => ({ label: d.k, short: short(d.k), v: d.eve && d.eve.uasW != null ? (d.eve.uasW || 0) + (d.eve.uasI || 0) : null })), { maxV: 6.5, colorFn: d => d.v >= 4 ? "#ef4444" : d.v >= 2 ? "#f59e0b" : "#34d399" }) }),
    h("div", { class: "small" }, "Fylls i via kvällsavstämningen.")));

  /* --- Medicin --- */
  const medCard = h("div", { class: "card" }, h("h2", null, "Medicin"));
  S().meds.forEach(m => {
    if (m.kind === "scheduled") {
      const sched = days.filter(d => d.k <= dk() && medScheduledOn(m, d.k));
      const taken = sched.filter(d => d.meds.some(e => e.med === m.id)).length;
      medCard.append(h("div", { class: "kv" }, h("span", null, m.name), h("span", null, taken + " av " + sched.length + " dagar" + (sched.length ? " (" + Math.round(taken / sched.length * 100) + " %)" : ""))));
    } else {
      const n = days.flatMap(d => d.meds).filter(e => e.med === m.id).length;
      medCard.append(h("div", { class: "kv" }, h("span", null, m.name + " (vid behov)"), h("span", null, n + " gånger")));
    }
  });
  root.append(medCard);

  /* --- Insikter --- */
  root.append(insights(days));
}

/** Jämför dagar med/utan en faktor */
export function compare(days, splitFn, valueFn) {
  const a = [], b = [];
  days.forEach(d => { const s = splitFn(d); const v = valueFn(d); if (s == null || v == null) return; (s ? a : b).push(v); });
  return { yes: avg(a), no: avg(b), ny: a.length, nn: b.length };
}
export function insightRows(days) {
  const nextSleep = d => d.sleep; // sömnen natten efter dagen d
  const rows = [];
  const add = (title, split, val, fmt, lowerBetter = true) => {
    const c = compare(days, split, val);
    if (c.ny && c.nn) rows.push({ title, ...c, fmt, lowerBetter });
  };
  add("Tid att somna – nikotin efter kvällsstart vs ren kväll", d => d.eveClean === null ? null : !d.eveClean, d => nextSleep(d)?.latency ?? null, fmtDur);
  add("Reflux (0–5) – nikotin på kvällen vs ren kväll", d => d.eveClean === null ? null : !d.eveClean, d => d.reflux, v => fmtNum(v, 1));
  add("Reflux – mat/dryck efter matstopp vs inte", d => d.hasData ? d.lateFood > 0 : null, d => d.reflux, v => fmtNum(v, 1));
  add("Tid att somna – kaffe efter kaffestopp vs inte", d => d.hasData ? d.lateCoffee > 0 : null, d => nextSleep(d)?.latency ?? null, fmtDur);
  add("Reflux – mer än 60 mg nikotin vs mindre", d => d.hasData ? d.snus.mg > 60 : null, d => d.reflux, v => fmtNum(v, 1));
  add("Sömnkvalitet (1–5) – ren kväll vs nikotin", d => d.eveClean === null ? null : d.eveClean, d => nextSleep(d)?.quality ?? null, v => fmtNum(v, 1), false);
  return rows;
}
function insights(days) {
  const card = h("div", { class: "card" }, h("h2", null, "Insikter – vad påverkar dig?"));
  const rows = insightRows(days);
  if (!rows.length) { card.append(h("p", { class: "small" }, "Här visas jämförelser när det finns dagar både med och utan t.ex. kvällsnikotin, sen mat eller sent kaffe. Fyll i sömndagbok och kvällsavstämning så blir det mer data.")); return card; }
  rows.forEach(r => {
    const better = r.lowerBetter ? r.no < r.yes : r.no > r.yes;
    card.append(h("div", { class: "ins" }, h("div", { class: "small" }, r.title),
      h("div", { class: "insv" },
        h("span", { class: "insy" }, r.fmt(r.yes), h("small", null, " (" + r.ny + " d)")),
        h("span", null, " vs "),
        h("span", { class: better ? "insn good" : "insn" }, r.fmt(r.no), h("small", null, " (" + r.nn + " d)")))));
  });
  card.append(h("p", { class: "small mt" }, "Få dagar ger osäkra siffror – mönstret blir tydligare efter ett par veckor."));
  return card;
}
