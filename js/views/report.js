// Vy: Rapport till vårdcentralen + export
import { S, st, eventsBetween } from "../store.js";
import { dk, h, hm, addDk, fmtDate, fmtNum, fmtDur, avg, sum, esc, parseDk } from "../util.js";
import { daySummary, range, medScheduledOn, bpLevel, product } from "../logic.js";
import { insightRows } from "./stats.js";
import { describe } from "./diary.js";
import { symLabel } from "../actions.js";
import { toast } from "../ui.js";

let from = null, to = null;

export function renderReport(root) {
  to = to || dk(); from = from || addDk(dk(), -29);
  root.innerHTML = "";
  const fIn = h("input", { type: "date", value: from }), tIn = h("input", { type: "date", value: to });
  const out = h("div", { id: "report", class: "report" });
  const gen = () => { from = fIn.value || from; to = tIn.value || to; out.innerHTML = buildReport(from, to); };
  root.append(h("div", { class: "card noprint" }, h("h2", null, "Rapport till vården"),
    h("p", { class: "small" }, "Sammanställning av allt du loggat – visa för vårdcentralen, skriv ut eller spara som PDF."),
    h("div", { class: "inrow2" }, h("label", null, "Från", fIn), h("label", null, "Till", tIn)),
    h("div", { class: "seg mt" }, ...[7, 14, 30, 60, 90].map(n => h("button", { onclick: () => { fIn.value = addDk(dk(), -(n - 1)); tIn.value = dk(); gen(); } }, n + " d"))),
    h("div", { class: "rowbtns" },
      h("button", { class: "on", onclick: () => { gen(); setTimeout(() => window.print(), 100); } }, "🖨️ Skriv ut / PDF"),
      h("button", { onclick: () => { gen(); shareReport(); } }, "📤 Dela rapport")),
    h("div", { class: "rowbtns" },
      h("button", { onclick: () => { gen(); shareFile("snuskoll-logg-" + from + "-" + to + ".csv", toCSV(from, to), "text/csv"); } }, "📊 Exportera CSV"))));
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

const REPORT_CSS = `body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111;margin:16px;font-size:12px}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px;border-bottom:2px solid #333;padding-bottom:2px}table{border-collapse:collapse;width:100%;margin:4px 0}th,td{border:1px solid #bbb;padding:3px 5px;text-align:left;vertical-align:top}th{background:#eee}.muted{color:#555}.hi{background:#fde2e2}.kpis{display:flex;flex-wrap:wrap;gap:6px}.kpis div{border:1px solid #bbb;border-radius:6px;padding:6px 8px;min-width:120px}.kpis b{display:block;font-size:15px}`;

function T(headers, rows) {
  if (!rows.length) return '<p class="muted">Inget loggat.</p>';
  return "<table><tr>" + headers.map(x => "<th>" + esc(x) + "</th>").join("") + "</tr>" +
    rows.map(r => "<tr" + (r.cls ? ` class="${r.cls}"` : "") + ">" + (r.cells || r).map(c => "<td>" + esc(c ?? "–") + "</td>").join("") + "</tr>").join("") + "</table>";
}

export function buildReport(fromK, toK) {
  const days = range(fromK, toK).map(daySummary);
  const s = S();
  const fromTs = parseDk(fromK).getTime(), toTs = parseDk(addDk(toK, 1)).getTime();
  const ev = eventsBetween(fromTs, toTs);
  const used = days.filter(d => d.hasData);
  const mg = avg(used.map(d => d.snus.mg)), cnt = avg(used.map(d => d.snus.count));
  const eveKnown = days.filter(d => d.eveClean !== null && d.k < dk());
  const sleeps = days.filter(d => d.sleep);
  const bpList = ev.filter(e => e.t === "bp"), hv = ev.filter(e => e.t === "hives"), sym = ev.filter(e => e.t === "sym"), meds = ev.filter(e => e.t === "med");
  let o = `<h1>Egenlogg – reflux, sömn, nikotin, blodtryck & hud</h1>
  <div class="muted">Period ${fromK} – ${toK} (${days.length} dagar, ${used.length} med loggning) · Skapad ${dk()} ${hm(Date.now())} · Fas: ${esc(s.phase.name)} sedan ${s.phase.start}</div>`;
  if (s.allergies) o += `<h2>Allergier / överkänslighet</h2><p><b>${esc(s.allergies)}</b></p>`;
  if (s.planNotes) o += `<h2>Plan / ordinationer</h2><p>${esc(s.planNotes).replace(/\n/g, "<br>")}</p>`;

  o += `<h2>Sammanfattning</h2><div class="kpis">
   <div>Nikotin snitt<b>${fmtNum(mg, 0)} mg/dag</b><span class="muted">tidigare ca ${s.oldLevelMg} mg</span></div>
   <div>Prillor snitt<b>${fmtNum(cnt, 1)} /dag</b></div>
   <div>Kvällar utan nikotin<b>${eveKnown.filter(d => d.eveClean).length} av ${eveKnown.length}</b></div>
   <div>Tid att somna snitt<b>${fmtDur(avg(sleeps.map(d => d.sleep.latency)))}</b><span class="muted">${sleeps.length} nätter ifyllda</span></div>
   <div>Sömntid snitt<b>${fmtDur(avg(sleeps.map(d => d.sc?.tst)))}</b></div>
   <div>Sömnkvalitet snitt<b>${fmtNum(avg(sleeps.map(d => d.sleep.quality)), 1)} /5</b></div>
   <div>Refluxsymtom<b>${sym.length} episoder</b><span class="muted">snitt ${fmtNum(avg(sym.map(x => x.sev)), 1)}/5</span></div>
   <div>Blodtryck snitt<b>${bpList.length ? Math.round(avg(bpList.map(b => b.sys))) + "/" + Math.round(avg(bpList.map(b => b.dia))) : "–"}</b><span class="muted">${bpList.length} mätningar</span></div>
   <div>Utslag<b>${hv.length} episoder</b></div></div>`;

  // Mediciner
  o += `<h2>Mediciner</h2>` + T(["Medicin", "Typ", "Tagen", "Kommentar"], s.meds.map(m => {
    if (m.kind === "scheduled") {
      const sch = days.filter(d => d.k <= dk() && medScheduledOn(m, d.k)), tk = sch.filter(d => d.meds.some(e => e.med === m.id)).length;
      return [m.name + (m.dose ? " " + m.dose : ""), "Schemalagd " + (m.times || []).join(", ") + (m.everyDays > 1 ? " var " + m.everyDays + ":e dag" : ""), tk + " av " + sch.length + " dagar", m.note || ""];
    }
    const n = meds.filter(e => e.med === m.id);
    return [m.name, "Vid behov", n.length + " gånger", n.length ? "senast " + dk(n[n.length - 1].ts) + " " + hm(n[n.length - 1].ts) : ""];
  }).concat(meds.filter(e => e.med === "other").map(e => [e.name, "Övrig", dk(e.ts) + " " + hm(e.ts), e.dose || ""])));

  // Symtom
  o += `<h2>Symtom (reflux m.m.)</h2>` + T(["Datum", "Tid", "Symtom", "Styrka", "Varade", "Medicin under tiden", "Anteckning"], sym.map(x => {
    const during = meds.filter(m => m.ts >= x.ts - 10 * 60000 && m.ts <= (x.end || x.ts + 3 * 3600000)).map(m => m.name + " " + hm(m.ts)).join(", ");
    return { cells: [dk(x.ts), hm(x.ts), (x.kinds || [x.kind]).map(symLabel).join(", "), x.sev + "/5", x.end ? fmtDur((x.end - x.ts) / 60000) : "–", during, x.note || ""], cls: x.sev >= 4 ? "hi" : "" };
  }));

  // Blodtryck
  const hiBp = bpList.filter(b => bpLevel(b.sys, b.dia) !== "ok" && bpLevel(b.sys, b.dia) !== "low").length;
  o += `<h2>Blodtryck</h2><p class="muted">${bpList.length} mätningar · ${hiBp} på/över 135/85 · snitt ${bpList.length ? Math.round(avg(bpList.map(b => b.sys))) + "/" + Math.round(avg(bpList.map(b => b.dia))) + ", puls " + fmtNum(avg(bpList.map(b => b.pulse)), 0) : "–"}</p>` +
    T(["Datum", "Tid", "Övre", "Nedre", "Puls", "Arm", "Anteckning"], bpList.map(b => ({ cells: [dk(b.ts), hm(b.ts), b.sys, b.dia, b.pulse, b.arm, b.note || ""], cls: bpLevel(b.sys, b.dia) === "ok" ? "" : "hi" })));

  // Utslag
  o += `<h2>Utslag / urtikaria</h2>` + T(["Datum", "Tid", "Mängd", "Klåda", "Var", "Svullnad", "Möjlig utlösare", "Varade", "Anteckning"], hv.map(x => ({
    cells: [dk(x.ts), hm(x.ts), x.sev + "/5", (x.itch ?? "–") + "/5", (x.areas || []).join(", "), (x.swell || []).join(", "), (x.trigger || []).join(", "), x.end ? fmtDur((x.end - x.ts) / 60000) : "–", x.note || ""], cls: (x.swell || []).length ? "hi" : ""
  })));
  if (hv.length) {
    // Vad åt/drack han 0–12 h före utslagen?
    const before = hv.map(x => {
      const f = ev.filter(e => e.t === "food" && e.ts <= x.ts && e.ts >= x.ts - 12 * 3600000);
      return [dk(x.ts) + " " + hm(x.ts), f.map(e => hm(e.ts) + " " + (e.what || "") + (e.items?.length ? " [" + e.items.join(", ") + "]" : "")).join("; ") || "inget loggat"];
    });
    o += `<p class="muted">Mat/dryck 12 timmar före varje utslag:</p>` + T(["Utslag", "Mat & dryck före"], before);
  }

  // Sömn
  o += `<h2>Sömndagbok</h2>` + T(["Natt", "I säng", "Släckte", "Somnade efter", "Vaknade ggr", "Vaken totalt", "Vaknade", "Steg upp", "Sömntid", "Effektivitet", "Kvalitet", "Reflux natt", "Väcktes av"],
    sleeps.map(d => { const z = d.sleep, c = d.sc; return { cells: [d.k, z.bed, z.lightsOut, fmtDur(z.latency), z.wakings, fmtDur(z.waso), z.finalWake, z.outOfBed, c ? fmtDur(c.tst) : "–", c?.eff != null ? c.eff + " %" : "–", (z.quality ?? "–") + "/5", (z.nightReflux ?? "–") + "/5", (z.wokeBy || []).join(", ")], cls: (z.latency || 0) >= 60 ? "hi" : "" }; }));

  // Dag för dag
  o += `<h2>Dag för dag</h2>` + T(["Datum", "Prillor", "Nikotin mg", "Nikotin efter " + s.zones.eveningStart, "Kaffe", "Mat/dryck efter matstopp", "Reflux kväll", "Ont svälja", "Klåda", "Rygg", "Stress", "Form", "Symtom", "Utslag"],
    used.map(d => [fmtDate(d.k), d.snus.count, fmtNum(d.snus.mg), d.eveNic ? d.eveNic + " st" : "nej", d.coffee, d.lateFood ? "ja" : "nej", d.eve?.reflux ?? "–", d.eve?.swallow ?? "–", d.eve?.itch ?? "–", d.eve?.back ?? "–", d.eve?.stress ?? "–", d.eve?.mood ?? "–", d.sym.length, d.hives.length]));

  // Mat & dryck – frekvens
  const freq = {};
  ev.filter(e => e.t === "food").forEach(e => (e.items || []).forEach(i => freq[i] = (freq[i] || 0) + 1));
  o += `<h2>Mat & dryck (antal gånger)</h2>` + T(["Innehåll", "Antal"], Object.entries(freq).sort((a, b) => b[1] - a[1]));

  // Insikter
  const ins = insightRows(days);
  if (ins.length) o += `<h2>Samband (egna jämförelser)</h2>` + T(["Jämförelse", "Med faktorn", "Utan", "Antal dagar"], ins.map(r => [r.title, r.fmt(r.yes), r.fmt(r.no), r.ny + " / " + r.nn]));

  // Anteckningar
  const notes = ev.filter(e => e.t === "note" || e.t === "phase");
  const dayNotes = days.filter(d => d.eve?.note || d.sleep?.note).map(d => [d.k, [d.eve?.note && "Kväll: " + d.eve.note, d.sleep?.note && "Natt: " + d.sleep.note].filter(Boolean).join(" · ")]);
  o += `<h2>Anteckningar</h2>` + T(["Datum", "Text"], notes.map(n => [dk(n.ts) + " " + hm(n.ts), describe(n)]).concat(dayNotes));
  o += `<p class="muted">Egenrapporterade data från appen SnusKoll & Reflux.</p>`;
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
