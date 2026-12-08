// Vy: Rapport till vårdcentralen + export
import { S, st, save, eventsBetween } from "../store.js";
import { dk, h, hm, addDk, fmtDate, fmtNum, fmtDur, avg, sum, esc, parseDk } from "../util.js";
import { daySummary, range, medScheduledOn, bpLevel, product, metrics, uasLabel } from "../logic.js";
import { insightRows } from "./stats.js";
import { describe } from "./diary.js";
import { symLabel } from "../actions.js";
import { toast } from "../ui.js";

let from = null, to = null;
const TOPICS = [
  { v: "reflux", l: "😣 Reflux" }, { v: "sleep", l: "😴 Sömn" }, { v: "bp", l: "🩺 Blodtryck" },
  { v: "hives", l: "🔴 Utslag" }, { v: "snus", l: "🟫 Snus/nikotin" }, { v: "meds", l: "💊 Mediciner" }];

export function renderReport(root) {
  const s = S();
  s.reportTopics = s.reportTopics || TOPICS.map(t => t.v);
  to = to || dk(); from = from || addDk(dk(), -13);
  root.innerHTML = "";
  root.append(h("p", { class: "lead" }, "Välj vad läkaren ska se. Första sidan blir en kort sammanfattning – detaljerna kan du lägga till som bilaga."));
  const fIn = h("input", { type: "date", value: from }), tIn = h("input", { type: "date", value: to });
  const out = h("div", { id: "report", class: "report" });
  const gen = () => { from = fIn.value || from; to = tIn.value || to; out.innerHTML = buildReport(from, to, s.reportTopics, !!s.reportDetails); };
  fIn.onchange = gen; tIn.onchange = gen;
  const topics = h("div", { class: "chips" }, ...TOPICS.map(t => h("button", { class: "chip" + (s.reportTopics.includes(t.v) ? " on" : ""), onclick: e => {
    const i = s.reportTopics.indexOf(t.v); i >= 0 ? s.reportTopics.splice(i, 1) : s.reportTopics.push(t.v);
    e.currentTarget.classList.toggle("on"); save(); gen();
  } }, t.l)));
  const det = h("input", { type: "checkbox", class: "tgl" }); det.checked = !!s.reportDetails;
  det.onchange = () => { s.reportDetails = det.checked; save(); gen(); };
  const q = h("textarea", { rows: 3, placeholder: "t.ex. Ska jag fortsätta med Omeprazol? Kan utslagen hänga ihop med maten? Är blodtrycket ok?" });
  q.value = s.vcQuestions || ""; q.onchange = () => { s.vcQuestions = q.value; save(); gen(); };
  root.append(h("div", { class: "card noprint" },
    h("h2", null, "1. Period"),
    h("div", { class: "seg" }, ...[7, 14, 30, 60, 90].map(n => h("button", { onclick: () => { fIn.value = addDk(dk(), -(n - 1)); tIn.value = dk(); gen(); } }, n + " d"))),
    h("div", { class: "inrow2" }, h("label", null, "Från", fIn), h("label", null, "Till", tIn)),
    h("h2", { class: "mt" }, "2. Vad ska med?"), topics,
    h("label", { class: "srow mt" }, h("span", null, "Bifoga detaljer (alla värden, tabeller)", h("small", null, "Av = bara sammanfattning på en sida")), det),
    h("h2", { class: "mt" }, "3. Mina frågor till läkaren"), q,
    h("h2", { class: "mt" }, "4. Visa eller skicka"),
    h("div", { class: "rowbtns" },
      h("button", { class: "on", onclick: () => { gen(); setTimeout(() => window.print(), 100); } }, "🖨️ Skriv ut / PDF"),
      h("button", { onclick: () => { gen(); shareReport(); } }, "📤 Dela")),
    h("div", { class: "rowbtns" }, h("button", { onclick: () => shareFile("snuskoll-logg-" + from + "-" + to + ".csv", toCSV(from, to), "text/csv") }, "📊 Exportera all data (CSV)")),
    h("p", { class: "small mt" }, "Tips: på besöket kan du bara visa skärmen nedan för läkaren.")));
  root.append(out);
  gen();
}

function shareReport() {
  const html = `<!DOCTYPE html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Egenlogg ${from} – ${to}</title><style>${REPORT_CSS}</style></head><body>${document.getElementById("report").innerHTML}</body></html>`;
  shareFile("egenlogg-" + from + "-" + to + ".html", html, "text/html");
}
export async function shareFile(name, content, type) {
  const blob = new Blob([content], { type: type + ";charset=utf-8" });
  try {
    const file = new File([blob], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast("Filen laddas ner: " + name);
}

const REPORT_CSS = `body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111;margin:16px;font-size:12px}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px;border-bottom:2px solid #333;padding-bottom:2px}table{border-collapse:collapse;width:100%;margin:4px 0}th,td{border:1px solid #bbb;padding:3px 5px;text-align:left;vertical-align:top}th{background:#eee}.muted{color:#555}.hi{background:#fde2e2}.kpis{display:flex;flex-wrap:wrap;gap:6px}.kpis div{border:1px solid #bbb;border-radius:6px;padding:6px 8px;min-width:120px}.kpis b{display:block;font-size:15px}.rbox{border:1px solid #bbb;border-radius:6px;padding:8px;margin:8px 0}.rbox.red{border-color:#d33;background:#fdecec}.kvt th{width:45%;background:#f4f4f4;font-weight:600}.up{color:#18794e;font-weight:600}.down{color:#c62828;font-weight:600}`;

function T(headers, rows) {
  if (!rows.length) return '<p class="muted">Inget loggat.</p>';
  return "<table><tr>" + headers.map(x => "<th>" + esc(x) + "</th>").join("") + "</tr>" +
    rows.map(r => "<tr" + (r.cls ? ` class="${r.cls}"` : "") + ">" + (r.cells || r).map(c => "<td>" + esc(c ?? "–") + "</td>").join("") + "</tr>").join("") + "</table>";
}

/* Trend mot föregående period lika lång */
function tr(cur, prev, { lower = true, fmt = v => fmtNum(v, 1), unit = "" } = {}) {
  if (cur == null) return "–";
  let s = fmt(cur) + unit;
  if (prev != null && Math.abs(cur - prev) > 0.0001) {
    const better = lower ? cur < prev : cur > prev;
    s += ` <span class="${better ? "up" : "down"}">${cur < prev ? "↓" : "↑"} från ${fmt(prev)}${unit}</span>`;
  }
  return s;
}
function KV(rows) {
  return "<table class='kvt'>" + rows.filter(Boolean).map(([k, v, cls]) => `<tr${cls ? ` class="${cls}"` : ""}><th>${esc(k)}</th><td>${v}</td></tr>`).join("") + "</table>";
}

export function buildReport(fromK, toK, topics, details) {
  topics = topics || ["reflux", "sleep", "bp", "hives", "snus", "meds"];
  const s = S();
  const n = range(fromK, toK).length;
  const M = metrics(fromK, toK), P = metrics(addDk(fromK, -n), addDk(fromK, -1));
  const hasPrev = P.used >= Math.min(5, Math.ceil(n / 2)); // jämför bara om förra perioden har tillräckligt med data
  const fromTs = parseDk(fromK).getTime(), toTs = parseDk(addDk(toK, 1)).getTime();
  const ev = eventsBetween(fromTs, toTs);
  const on = t => topics.includes(t);
  const med = id => M.adherence.find(a => a.m.id === id);
  const adh = a => a ? a.taken + " av " + a.sched + " dagar" + (a.sched ? " (" + Math.round(a.taken / a.sched * 100) + " %)" : "") : "–";

  let o = `<h1>Egenlogg till vårdcentralen</h1>
  <div class="muted">Period ${fromK} – ${toK} (${n} dagar, ${M.used} med loggning) · Skapad ${dk()}${hasPrev ? " · Pilar jämför med de " + n + " dagarna innan" : ""}</div>`;
  if (s.allergies) o += `<div class="rbox red"><b>Allergi/överkänslighet:</b> ${esc(s.allergies)}</div>`;
  if (s.vcQuestions) o += `<div class="rbox"><b>Mina frågor:</b><br>${esc(s.vcQuestions).replace(/\n/g, "<br>")}</div>`;
  o += M.alarm.length
    ? `<div class="rbox red"><b>⚠️ Larmsymtom rapporterade:</b> ${M.alarm.map(a => a.k + ": " + esc(a.list.join(", "))).join("; ")}</div>`
    : (on("reflux") ? `<div class="rbox"><b>Larmsymtom:</b> inga rapporterade (mat som fastnar, kräkning, blod, svart avföring, viktnedgång).</div>` : "");

  if (on("reflux")) {
    const nov = M.prn.find(p => p.m.id === "novalucol"), gal = M.prn.find(p => p.m.id === "galieve");
    const pn = P.prn || [];
    o += `<h2>Reflux / magkatarr</h2>` + KV([
      ["Dagar med besvär", M.refluxDays + " av " + M.used + " dagar · ≈ " + tr(M.refluxPerWeek, hasPrev ? P.refluxPerWeek : null, { unit: "/vecka" })],
      ["Nätter med besvär", M.refluxNights + " av " + M.sleepN + " ifyllda nätter"],
      ["Refluxbesvär på kvällen (0–5)", tr(M.refluxEve, hasPrev ? P.refluxEve : null)],
      ["Smärtepisoder", M.symN + " st · snitt " + fmtNum(M.symSev, 1) + "/5"],
      ["Novalucol / Galieve vid behov", (nov ? nov.n : 0) + " / " + (gal ? gal.n : 0) + " gånger"],
      ["Omeprazol tagen", adh(med("omep"))],
      ["Mat/dryck efter matstopp", M.lateFoodDays + (M.lateFoodDays === 1 ? " dag" : " dagar") + (M.lateFoodExcDays ? " (varav " + M.lateFoodExcDays + " undantag)" : "")],
      ["Kaffe/koffein efter kaffestopp", M.lateCoffeeDays + (M.lateCoffeeDays === 1 ? " dag" : " dagar") + (M.lateCoffeeExcDays ? " (varav " + M.lateCoffeeExcDays + " undantag)" : "")]
    ]);
  }
  if (on("sleep")) o += `<h2>Sömn</h2>` + KV([
    ["Nätter ifyllda", M.sleepN + " av " + n],
    ["Tid att somna (snitt)", tr(M.latency, hasPrev ? P.latency : null, { fmt: fmtDur })],
    ["Nätter med ≥ 60 min att somna", M.lateSleep + " st"],
    ["Sömntid (snitt)", tr(M.tst, hasPrev ? P.tst : null, { lower: false, fmt: fmtDur })],
    ["Sömneffektivitet", tr(M.eff, hasPrev ? P.eff : null, { lower: false, fmt: v => fmtNum(v, 0), unit: " %" })],
    ["Uppvaknanden per natt", tr(M.wakings, hasPrev ? P.wakings : null)],
    ["Sömnkvalitet (1–5)", tr(M.quality, hasPrev ? P.quality : null, { lower: false })],
    M.wokeTop ? ["Vanligaste orsak att vakna", esc(M.wokeTop)] : null
  ]);
  if (on("bp")) o += `<h2>Blodtryck (hemmamätning)</h2>` + KV([
    ["Antal mätningar", M.bpN + " (" + new Set(M.bp.map(b => b.sess || b.id)).size + " tillfällen)" + (s.bp.enabled ? " · planerat var " + s.bp.everyDays + ":e dag" : "")],
    ["Medelvärde", M.bpN ? Math.round(M.sys) + "/" + Math.round(M.dia) + " mmHg" + (hasPrev && P.bpN ? ` <span class="muted">(innan ${Math.round(P.sys)}/${Math.round(P.dia)})</span>` : "") : "–", M.bpN && (M.sys >= 135 || M.dia >= 85) ? "hi" : ""],
    ["Medelpuls", M.pulse != null ? Math.round(M.pulse) + " slag/min" : "–"],
    ["Högsta värde", M.bpMax ? M.bpMax.sys + "/" + M.bpMax.dia + " (" + dk(M.bpMax.ts) + ")" : "–"],
    ["På/över 135/85", M.bpHigh + " av " + M.bpN]
  ]);
  if (on("hives")) {
    const u = M.uas7;
    o += `<h2>Nässelutslag (urtikaria)</h2>` + KV([
      ["UAS7 senaste 7 dagarna", u ? (u.days >= 4 ? u.score + "/42" + (u.days < 7 ? " (" + u.days + " av 7 dagar, uppskattat " + u.est + ")" : "") + " – " + uasLabel(u.est) : "för få dagar (" + u.days + " av 7 ifyllda)") : "ej skattat"],
      ["UAS7 snitt för perioden", M.uasWeekly != null ? tr(M.uasWeekly, hasPrev ? P.uasWeekly : null, { fmt: v => fmtNum(v, 0) + "/42" }) + " (" + M.uasDays + " dagar skattade)" : "–"],
      ["Utslagsepisoder", M.hivesN + " st · ≈ " + fmtNum(M.hivesPerWeek, 1) + "/vecka"],
      M.areasTop ? ["Vanligaste ställen", esc(M.areasTop)] : null,
      M.trigTop ? ["Misstänkta utlösare", esc(M.trigTop)] : null,
      ["Desloratadin tagen", adh(med("deslo"))]
    ]) + `<p class="muted">UAS7: 0 = utslagsfri, 1–6 välkontrollerad, 7–15 lindrig, 16–27 måttlig, 28–42 svår.</p>`;
  }
  if (on("snus")) o += `<h2>Snus / nikotin (nedtrappning)</h2>` + KV([
    ["Fas", esc(s.phase.name) + " sedan " + s.phase.start],
    ["Nikotin per dag (snitt)", tr(M.mg, hasPrev ? P.mg : null, { fmt: v => fmtNum(v, 0), unit: " mg" }) + ` <span class="muted">(förut ca ${s.oldLevelMg} mg${M.mg != null ? ", −" + Math.round((1 - M.mg / s.oldLevelMg) * 100) + " %" : ""})</span>`],
    ["Prillor per dag", tr(M.cnt, hasPrev ? P.cnt : null)],
    ["Kvällar utan nikotin efter " + s.zones.eveningStart, M.cleanEves + " av " + M.eves + (M.excEves ? " (" + M.excEves + " med nikotin som undantag)" : "")]
  ]);
  if (on("meds")) o += `<h2>Mediciner</h2>` + KV(
    M.adherence.map(a => [a.m.name + (a.m.dose ? " " + a.m.dose : ""), "Schemalagd: " + adh(a)])
      .concat(M.prn.map(p => [p.m.name, "Vid behov: " + p.n + " gånger"]))
      .concat(ev.filter(e => e.t === "med" && e.med === "other").map(e => [e.name, "Övrig: " + dk(e.ts) + " " + hm(e.ts)])));
  if (s.planNotes && (on("meds") || on("reflux"))) o += `<h2>Plan från vården</h2><p>${esc(s.planNotes).replace(/\n/g, "<br>")}</p>`;

  if (details) o += `<div class="pagebreak"></div><h1>Bilaga – detaljer</h1>` + buildDetails(fromK, toK, topics, ev, M);
  o += `<p class="muted">Egenrapporterade data från appen SnusKoll & Reflux.</p>`;
  return o;
}

function buildDetails(fromK, toK, topics, ev, M) {
  const on = t => topics.includes(t), days = M.days, used = days.filter(d => d.hasData), s = S();
  const meds = ev.filter(e => e.t === "med");
  let o = "";
  if (on("reflux")) {
    o += `<h2>Symtom</h2>` + T(["Datum", "Tid", "Symtom", "Styrka", "Varade", "Medicin under tiden", "Anteckning"], M.sym.map(x => {
      const during = meds.filter(m => m.ts >= x.ts - 10 * 60000 && m.ts <= (x.end || x.ts + 3 * 3600000)).map(m => m.name + " " + hm(m.ts)).join(", ");
      return { cells: [dk(x.ts), hm(x.ts), (x.kinds || [x.kind]).map(symLabel).join(", "), x.sev + "/5", x.end ? fmtDur((x.end - x.ts) / 60000) : "–", during, x.note || ""], cls: x.sev >= 4 ? "hi" : "" };
    }));
    o += `<h2>Dag för dag – reflux & vanor</h2>` + T(["Datum", "Reflux kväll", "Ont svälja", "Nikotin mg", "Nikotin kväll", "Kaffe", "Sen mat/dryck", "Stress", "Form"],
      used.map(d => [fmtDate(d.k), d.eve?.reflux ?? "–", d.eve?.swallow ?? "–", fmtNum(d.snus.mg, 0), d.eveNic ? d.eveNic + " st" : "nej", d.coffee, d.lateFood ? "ja" : "nej", d.eve?.stress ?? "–", d.eve?.mood ?? "–"]));
  }
  if (on("sleep")) o += `<h2>Sömndagbok</h2>` + T(["Natt", "I säng", "Släckte", "Somnade efter", "Vaknade ggr", "Vaken totalt", "Vaknade", "Uppe", "Sömntid", "Effekt.", "Kvalitet", "Reflux natt", "Väcktes av"],
    days.filter(d => d.sleep).map(d => { const z = d.sleep, c = d.sc; return { cells: [d.k, z.bed, z.lightsOut, fmtDur(z.latency), z.wakings, fmtDur(z.waso), z.finalWake, z.outOfBed, c ? fmtDur(c.tst) : "–", c?.eff != null ? c.eff + " %" : "–", (z.quality ?? "–") + "/5", (z.nightReflux ?? "–") + "/5", (z.wokeBy || []).join(", ")], cls: (z.latency || 0) >= 60 ? "hi" : "" }; }));
  if (on("bp")) o += `<h2>Alla blodtrycksmätningar</h2>` + T(["Datum", "Tid", "Övre", "Nedre", "Puls", "Arm", "Anteckning"], M.bp.map(b => ({ cells: [dk(b.ts), hm(b.ts), b.sys, b.dia, b.pulse, b.arm, b.note || ""], cls: bpLevel(b.sys, b.dia) === "ok" ? "" : "hi" })));
  if (on("hives")) {
    o += `<h2>UAS per dag</h2>` + T(["Datum", "Kvaddlar (0–3)", "Klåda (0–3)", "UAS"], days.filter(d => d.eve && d.eve.uasW != null).map(d => [d.k, d.eve.uasW, d.eve.uasI ?? "–", (d.eve.uasW || 0) + (d.eve.uasI || 0)]));
    o += `<h2>Utslagsepisoder</h2>` + T(["Datum", "Tid", "Mängd", "Klåda", "Var", "Svullnad", "Möjlig utlösare", "Varade", "Mat/dryck 12 h före", "Anteckning"], M.hv.map(x => {
      const f = ev.filter(e => e.t === "food" && e.ts <= x.ts && e.ts >= x.ts - 12 * 3600000).map(e => hm(e.ts) + " " + (e.what || "") + (e.items?.length ? " [" + e.items.join(", ") + "]" : "")).join("; ");
      return { cells: [dk(x.ts), hm(x.ts), x.sev + "/5", (x.itch ?? "–") + "/5", (x.areas || []).join(", "), (x.swell || []).join(", "), (x.trigger || []).join(", "), x.end ? fmtDur((x.end - x.ts) / 60000) : "–", f || "–", x.note || ""], cls: (x.swell || []).length ? "hi" : "" };
    }));
  }
  if (on("snus")) o += `<h2>Snus per dag</h2>` + T(["Datum", "Prillor", "mg", "Efter " + s.zones.eveningStart], used.map(d => [fmtDate(d.k), d.snus.count, fmtNum(d.snus.mg), d.eveNic ? d.eveNic + " st" : "nej"]));
  if (on("meds")) o += `<h2>Alla medicinintag</h2>` + T(["Datum", "Tid", "Medicin"], meds.map(e => [dk(e.ts), hm(e.ts), e.name + (e.dose ? " " + e.dose : "")]));
  const ins = insightRows(days);
  if (ins.length) o += `<h2>Egna jämförelser</h2>` + T(["Jämförelse", "Med faktorn", "Utan", "Dagar"], ins.map(r => [r.title, r.fmt(r.yes), r.fmt(r.no), r.ny + " / " + r.nn]));
  const notes = ev.filter(e => e.t === "note" || e.t === "phase").map(x => [dk(x.ts) + " " + hm(x.ts), describe(x)])
    .concat(days.filter(d => d.eve?.note || d.sleep?.note).map(d => [d.k, [d.eve?.note && "Kväll: " + d.eve.note, d.sleep?.note && "Natt: " + d.sleep.note].filter(Boolean).join(" · ")]));
  o += `<h2>Anteckningar</h2>` + T(["Datum", "Text"], notes);
  return o;
}
function toCSV(fromK, toK) {
  const ev = eventsBetween(parseDk(fromK).getTime(), parseDk(addDk(toK, 1)).getTime());
  const q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const rows = [["Datum", "Tid", "Typ", "Beskrivning", "Värde1", "Värde2", "Värde3"]];
  ev.forEach(e => {
    const v = e.t === "bp" ? [e.sys, e.dia, e.pulse] : e.t === "snus" ? [e.mg, "", ""] : e.t === "sym" || e.t === "hives" ? [e.sev, e.itch ?? "", e.end ? Math.round((e.end - e.ts) / 60000) : ""] : ["", "", ""];
    rows.push([dk(e.ts), hm(e.ts), e.t, describe(e), ...v]);
  });
  range(fromK, toK).forEach(k => {
    const d = st().days[k]; if (!d) return;
    if (d.sleep) rows.push([k, d.sleep.bed, "sömn", `Släckte ${d.sleep.lightsOut}, somnade efter ${d.sleep.latency} min, vaknade ${d.sleep.wakings} ggr, uppe ${d.sleep.outOfBed}, kvalitet ${d.sleep.quality}/5`, d.sleep.latency, d.sleep.quality, d.sleep.nightReflux]);
    if (d.eve) rows.push([k, "", "kväll", `Reflux ${d.eve.reflux}/5, svälja: ${d.eve.swallow || "–"}, stress ${d.eve.stress}/5, form ${d.eve.mood}/5`, d.eve.reflux, d.eve.stress, d.eve.mood]);
  });
  return "﻿" + rows.map(r => r.map(q).join(";")).join("\r\n");
}
