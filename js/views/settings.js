// Vy: Inställningar
import { S, st, save, addEvent, exportJSON, importJSON, resetAll } from "../store.js";
import { dk, h, uid } from "../util.js";
import { toast, confirmBox, formModal, requestNotif, notifState, notify, playSound, vibrate, forceUpdate } from "../ui.js";
export const APP_VERSION = "v14 (8 dec 20:55)";
import { shareFile } from "./report.js";

let rerender = () => { };
export function setSettingsRerender(fn) { rerender = fn; }

function inp(obj, key, type = "text", opts = {}) {
  const el = h("input", { type, value: obj[key] ?? "", placeholder: opts.placeholder || "", inputmode: type === "number" ? "decimal" : null, step: opts.step || null });
  el.addEventListener("change", () => {
    let v = el.value;
    if (type === "number") v = v === "" ? null : Number(String(v).replace(",", "."));
    if (opts.parse) v = opts.parse(v);
    obj[key] = v; save(); toast("Sparat ✓", 1200);
    if (opts.rerender) rerender();
  });
  return el;
}
const row = (label, el, hint) => h("label", { class: "srow" }, h("span", null, label, hint ? h("small", null, hint) : null), el);
const card = (title, ...kids) => h("div", { class: "card" }, h("h2", null, title), ...kids);

export function renderSettings(root) {
  const s = S();
  root.innerHTML = "";

  /* Notiser */
  const ns = notifState();
  root.append(card("Notiser & ljud",
    h("p", { class: "small" }, "Status: " + ({ granted: "✅ på", denied: "🔕 blockerade i webbläsaren", default: "inte aktiverade", unsupported: "stöds inte här (på iPhone: öppna appen från hemskärmen)" }[ns])),
    h("div", { class: "rowbtns" },
      h("button", { class: ns === "granted" ? "on" : "", onclick: async () => { await requestNotif(); rerender(); } }, "🔔 Aktivera notiser"),
      h("button", { onclick: () => { playSound("done"); vibrate([300, 150, 300]); notify("🔊 Testnotis", "Så här ser påminnelserna ut."); } }, "🔊 Testa")),
    h("p", { class: "small mt" }, "Påminnelser kommer när appen är öppen eller nyss använd. När telefonen varit låst en stund pausar systemet appen – då larmar den så fort du öppnar den igen.")));

  /* Dygnsrytm */
  root.append(card("Dygnsrytm",
    row("Går upp", inp(s, "wakeTime", "time", { rerender: true })),
    row("Läggdags", inp(s, "bedTime", "time", { rerender: true })),
    row("Kaffestopp", inp(s, "coffeeStop", "time")),
    row("Matstopp före läggdags", inp(s, "mealStopHours", "number", { step: "0.5" }), "timmar")));

  /* Snus */
  const prods = h("div");
  s.products.forEach(p => prods.append(h("div", { class: "subcard", style: { borderLeft: "4px solid " + p.color } },
    row("Namn", inp(p, "name")),
    row("Nikotin per prilla", inp(p, "mg", "number", { step: "0.1" }), "mg"),
    row("Maxmål per dag", inp(p, "max", "number"), "tomt = fritt"),
    p.until !== undefined ? row("Får tas fram till", inp(p, "until", "time")) : null,
    p.inMin !== undefined ? row("Max inne", inp(p, "inMin", "number"), "min") : null,
    p.stockLeft !== undefined ? row("Prillor kvar i lagret", inp(p, "stockLeft", "number"), "1 dosa = " + (p.perCan || 24)) : null,
    h("div", { class: "small" }, "Zon: " + ({ morning: "förmiddag", afternoon: "eftermiddag", evening: "kväll", any: "hela dygnet" }[p.zone]) + (p.caffeine ? " · " + p.caffeine + " mg koffein, följer kaffestoppet" : "")))));
  root.append(card("Snus",
    row("Förmiddag börjar", inp(s.zones, "morningStart", "time")),
    row("Eftermiddag börjar", inp(s.zones, "afternoonStart", "time")),
    row("Kvällszon börjar", inp(s.zones, "eveningStart", "time")),
    row("Prilla inne max", inp(s, "inMin", "number"), "min"),
    row("Paus mellan nikotinprillor (start)", inp(s, "pauseMin", "number"), "min"),
    row("Pausen ökar med", inp(s, "pauseStepMin", "number"), "min per steg (0 = av)"),
    row("…var", inp(s, "pauseStepDays", "number"), "dagar"),
    row("Längsta paus", inp(s, "pauseMaxMin", "number"), "min"),
    row("Ökningen började", inp(s, "pauseStepStart", "date")),
    row("Gamla nivån", inp(s, "oldLevelMg", "number"), "mg/dag"),
    prods));

  /* Allergier */
  root.append(card("Allergier & överkänslighet",
    h("label", { class: "srow col" }, h("span", null, "Visas i varningar och i rapporten till vården"),
      (() => { const t = h("textarea", { rows: 3 }); t.value = s.allergies || ""; t.onchange = () => { s.allergies = t.value; save(); toast("Sparat ✓", 1200); }; return t; })())));

  /* Fas & plan */
  root.append(card("Fas & plan",
    h("p", null, "Nuvarande fas: ", h("b", null, s.phase.name), " sedan " + s.phase.start),
    h("button", { class: "bigbtn cancel", onclick: newPhase }, "🏁 Starta ny fas (t.ex. Månad 2)"),
    h("label", { class: "srow col" }, h("span", null, "Plan / ordinationer från vården", h("small", null, "t.ex. hur Omeprazol ska trappas ner – visas i rapporten")),
      (() => { const t = h("textarea", { rows: 5, placeholder: "Ex: Omeprazol 20 mg dagligen till 8/1, därefter varannan dag i 2 veckor…" }); t.value = s.planNotes || ""; t.onchange = () => { s.planNotes = t.value; save(); toast("Sparat ✓", 1200); }; return t; })()),
    st().phases.length > 1 ? h("p", { class: "small" }, "Historik: " + st().phases.map(p => p.name + " (" + p.start + ")").join(" → ")) : null));

  /* Mediciner */
  const meds = h("div");
  s.meds.forEach((m, i) => {
    const sc = m.kind === "scheduled";
    meds.append(h("div", { class: "subcard" + (m.active ? "" : " dim") },
      row("Namn", inp(m, "name")),
      row("Dos", inp(m, "dose", "text", { placeholder: "t.ex. 20 mg" })),
      h("div", { class: "chips" },
        h("button", { class: "chip" + (sc ? " on" : ""), onclick: () => { m.kind = "scheduled"; if (!m.times?.length) m.times = ["08:00"]; save(); rerender(); } }, "Schemalagd"),
        h("button", { class: "chip" + (!sc ? " on" : ""), onclick: () => { m.kind = "prn"; save(); rerender(); } }, "Vid behov")),
      sc ? row("Tider", inp(m, "times", "text", { placeholder: "07:00, 19:00", parse: v => v.split(/[,\s]+/).map(x => x.trim().replace(".", ":")).filter(x => /^\d{1,2}:\d{2}$/.test(x)).map(x => x.padStart(5, "0")) }), "kommaseparerat") : null,
      sc ? row("Var X:e dag", inp(m, "everyDays", "number"), "1 = varje dag, 2 = varannan") : null,
      sc ? row("Startdatum", inp(m, "startDate", "date")) : null,
      row("Notering", inp(m, "note")),
      h("div", { class: "rowbtns" },
        h("button", { onclick: () => { m.active = !m.active; save(); rerender(); } }, m.active ? "Pausa" : "Aktivera"),
        h("button", { class: "danger", onclick: async () => { if (await confirmBox("Ta bort " + m.name + "?", "<p>Gamla loggningar finns kvar.</p>", "Ta bort", "Avbryt", true)) { s.meds.splice(i, 1); save(); rerender(); } } }, "Ta bort"))));
  });
  root.append(card("Mediciner & påminnelser", meds,
    h("button", { class: "bigbtn cancel", onclick: () => { s.meds.push({ id: uid(), name: "Ny medicin", dose: "", kind: "scheduled", times: ["08:00"], everyDays: 1, startDate: dk(), note: "", active: true }); save(); rerender(); } }, "➕ Lägg till medicin")));

  /* Blodtryck */
  root.append(card("Blodtryck",
    h("p", { class: "small" }, "Följ vårdcentralens instruktion (just nu: varannan dag). Mät gärna vid samma tid varje gång. Vill de ha täta mätningar en period – ställ in 1 = varje dag."),
    h("label", { class: "srow" }, h("span", null, "Påminnelse på"), (() => { const c = h("input", { type: "checkbox", class: "tgl" }); c.checked = s.bp.enabled; c.onchange = () => { s.bp.enabled = c.checked; save(); }; return c; })()),
    row("Var X:e dag", inp(s.bp, "everyDays", "number")),
    row("Klockan", inp(s.bp, "time", "time"))));

  /* Checklista */
  const cl = h("div");
  s.checks.forEach((c, i) => cl.append(h("div", { class: "inrow" }, inp(c, "text"), h("button", { class: "mini", onclick: () => { s.checks.splice(i, 1); save(); rerender(); } }, "✕"))));
  root.append(card("Daglig checklista", cl, h("button", { class: "bigbtn cancel", onclick: () => { s.checks.push({ id: uid(), text: "Ny vana" }); save(); rerender(); } }, "➕ Lägg till")));

  /* Data */
  const file = h("input", { type: "file", accept: ".json,application/json", style: { display: "none" } });
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const txt = await f.text();
      if (!await confirmBox("Återställa backup?", "<p>All nuvarande data ersätts med backupen.</p>", "Återställ", "Avbryt", true)) return;
      importJSON(txt); toast("Backup återställd ✅"); rerender();
    } catch (e) { toast("Kunde inte läsa filen: " + e.message); }
  };
  root.append(card("Data & backup",
    h("p", { class: "small" }, "Allt sparas bara i den här telefonen. Gör en backup då och då – på iPhone kan webbdata raderas om appen inte används på länge."),
    h("div", { class: "rowbtns" },
      h("button", { class: "on", onclick: () => { shareFile("snuskoll-backup-" + dk() + ".json", exportJSON(), "application/json"); st().lastBackup = dk(); save(); } }, "💾 Spara backup"),
      h("button", { onclick: () => file.click() }, "📂 Återställ backup")),
    file,
    st().lastBackup ? h("p", { class: "small" }, "Senaste backup: " + st().lastBackup) : null,
    h("div", { class: "rowbtns" }, h("button", { class: "danger", onclick: async () => {
      if (await confirmBox("Radera ALL data?", "<p class='d'>Alla loggar, inställningar och historik tas bort. Gör en backup först!</p>", "Radera allt", "Avbryt", true)) { resetAll(); toast("All data raderad"); rerender(); }
    } }, "🗑️ Radera all data"))));

  root.append(h("div", { class: "rowbtns" }, h("button", { onclick: async () => { const m = await import("../app.js"); m.showIntro(); } }, "❓ Visa introduktionen igen")));
  root.append(h("div", { class: "rowbtns" }, h("button", { class: "on", onclick: forceUpdate }, "🔄 Hämta senaste versionen")));
  root.append(h("p", { class: "small center" }, "SnusKoll & Reflux · version " + APP_VERSION + " · dina data påverkas inte av uppdateringar"));
}

async function newPhase() {
  const s = S();
  const v = await formModal("🏁 Ny fas", [
    { k: "name", label: "Namn", type: "text", value: "Månad " + (st().phases.length + 1) },
    { k: "start", label: "Startdatum", type: "date", value: dk() },
    { type: "info", html: "Justera sedan maxmål per sort, mediciner (t.ex. Omeprazol var 2:a dag) och planen nedan." }
  ], { validate: x => !x.name ? "Ange ett namn" : null });
  if (!v) return;
  s.phase = { name: v.name, start: v.start };
  st().phases.push({ name: v.name, start: v.start });
  addEvent({ t: "phase", name: v.name });
  toast("Fas \"" + v.name + "\" startad"); rerender();
}
