// Vy: Hem – allt viktigt för idag, med en ruta per sak som går att trycka på
import { S, st, save, getDayOf, eventsOn, getEvent, lastEvent } from "../store.js";
import { dk, h, hm, fmtNum, fmtDur, addDk, fmtDate } from "../util.js";
import { timer, snusDay, dueItems, mealStopTs, coffeeStopTs, bedTs, medScheduledOn, medTakenOn, bpNextDue, bpLevel, sleepNightKey, sleepCalc, uasDay, uas7, uasLabel, zoneAt } from "../logic.js";
import * as A from "../actions.js";
import { describe, ICON } from "./diary.js";

let rerender = () => { };
export function setHomeRerender(fn) { rerender = fn; }

export function renderHome(root) {
  const k = dk(), now = new Date();
  root.innerHTML = "";

  /* --- Att göra nu --- */
  const due = dueItems(now), fu = st().followup;
  const todo = h("div", { class: "card todo" }, h("h2", null, "👉 Att göra nu"));
  let nTodo = 0;
  if (fu && Date.now() >= fu.due) {
    const s = getEvent(fu.symId);
    if (s && !s.end) {
      nTodo++;
      todo.append(item("❓", "Har smärtan släppt?", "Du tog " + fu.med + " för en stund sedan",
        [["Ja", () => A.resolveSymptom(s.id), "ok"], ["Inte än", () => { st().followup.due = Date.now() + 10 * 60000; save(); rerender(); }]]));
    } else { st().followup = null; save(); }
  }
  due.forEach(it => {
    nTodo++;
    const act = { med: () => A.logMed(it.id), bp: () => A.bp(), sleep: () => A.sleepDiary(it.key.split(":")[1]), eve: () => A.evening() }[it.kind];
    todo.append(item(it.icon, it.title, it.body, [[it.kind === "med" ? "Tagit" : "Fyll i", act, "ok"], ["Senare", () => { getDayOf(k).dismissed[it.key] = true; save(); rerender(); }]]));
  });
  if (nTodo) root.append(todo);
  else root.append(h("div", { class: "card done-card" }, h("b", null, "✅ Inget att göra just nu"), h("div", { class: "small" }, "Tryck på en ruta nedan för att fylla i eller ändra något, eller på det gröna plus-tecknet för att logga.")));

  /* --- Pågår --- */
  const open = A.openSymptoms(), oh = A.openHives();
  if (open.length || oh.length) {
    const c = h("div", { class: "card active" }, h("h2", null, "Pågår just nu"));
    open.forEach(s => c.append(item("😣", (s.kinds || [s.kind]).map(A.symLabel).join(", "), "Sedan " + hm(s.ts) + " · " + s.sev + "/5 · " + fmtDur((Date.now() - s.ts) / 60000),
      [["Har släppt", () => A.resolveSymptom(s.id), "ok"], ["Tog Novalucol", () => A.logMed("novalucol")], ["Tog Galieve", () => A.logMed("galieve")]], true)));
    oh.forEach(s => c.append(item("🔴", "Utslag" + (s.areas?.length ? ": " + s.areas.join(", ") : ""), "Sedan " + hm(s.ts) + " · " + s.sev + "/5",
      [["Borta nu", () => A.endHives(s.id), "ok"]])));
    root.append(c);
  }

  /* --- Mini-timer --- */
  const t = timer();
  if (t) root.append(h("a", { href: "#snus", class: "minitimer", id: "miniTimer" }, "…"));

  /* --- Statusrutor --- */
  const grid = h("div", { class: "tiles" });
  // Sömn
  const nk = sleepNightKey(now), sl = st().days[nk]?.sleep, sc = sleepCalc(sl);
  grid.append(tile("😴", "Sömn", sl ? (sc ? fmtDur(sc.tst) + " sömn" : "Ifylld") : "Inte ifylld", sl ? "Somnade ca " + (sc ? sc.asleepAt : "–") + " · tryck för översikt" : "Tryck för att fylla i", !sl, () => sl ? (location.hash = "#somn") : A.sleepDiary(nk)));
  // Mediciner
  const sched = S().meds.filter(m => medScheduledOn(m, k));
  const takenN = sched.filter(m => medTakenOn(m.id, k).length >= Math.max(1, (m.times || []).length)).length;
  const allMeds = eventsOn(k, "med");
  const extra = allMeds.filter(e => !sched.some(m => m.id === e.med));
  grid.append(tile("💊", "Mediciner", allMeds.length + " tagna idag",
    (sched.length ? "Planerade: " + takenN + " av " + sched.length : "") + (extra.length ? (sched.length ? " · " : "") + "vid behov: " + extra.map(e => e.name).join(", ") : ""),
    takenN < sched.length, A.medPicker));
  // Blodtryck
  const lb0 = lastEvent("bp"), nd = bpNextDue();
  let lb = lb0;
  if (lb0) { // snitt av senaste mättillfället (mätning 1 + 2)
    const same = eventsOn(dk(lb0.ts), "bp").filter(e => lb0.sess ? e.sess === lb0.sess : e.id === lb0.id);
    lb = { sys: Math.round(same.reduce((a, e) => a + e.sys, 0) / same.length), dia: Math.round(same.reduce((a, e) => a + e.dia, 0) / same.length), n: same.length, ts: lb0.ts };
  }
  const bpDue = nd && nd <= k;
  grid.append(tile("🩺", "Blodtryck", lb ? lb.sys + "/" + lb.dia + (bpLevel(lb.sys, lb.dia) === "ok" ? "" : " ⚠️") : "Ingen mätning än",
    (lb ? (dk(lb.ts) === k ? "Idag" : fmtDate(dk(lb.ts))) + (lb.n > 1 ? " (snitt av " + lb.n + ")" : "") + " · " : "") + (bpDue ? "dags att mäta" : nd ? "nästa " + (nd === addDk(k, 1) ? "imorgon" : fmtDate(nd)) : ""), bpDue, A.bp));
  // Utslag (UAS)
  const ud = uasDay(k), u7 = uas7(k);
  grid.append(tile("🔴", "Utslag (UAS7)", u7 ? (u7.days >= 4 ? u7.score + "/42 · " + uasLabel(u7.est) : "Skattat " + u7.days + " av 7 dagar") : "Ej skattat", (u7 ? u7.days + " av 7 dagar ifyllda · " : "") + "logga nya utslag", false, A.hives));
  // Kväll
  const evK = dk(bedTs(now) - 6 * 3600000), eve = st().days[evK]?.eve;
  grid.append(tile("🌙", "Kvällsavstämning", eve ? "Ifylld ✓" : "Inte ifylld", eve ? "Reflux " + (eve.reflux ?? "–") + "/5 · UAS " + (ud ?? "–") : "Reflux, utslag, mående", !eve && now.getTime() > bedTs(now) - 3 * 3600000, () => A.evening()));
  // Snus
  const sn = snusDay(k);
  grid.append(tile("🟫", "Snus idag", sn.events.filter(e => e.mg > 0).length + " nikotin · " + sn.events.filter(e => !e.mg).length + " nikotinfria", fmtNum(sn.mg, 0) + " mg nikotin · " + (zoneAt(now) === "evening" ? "kvällszon: bara 0 mg" : "tryck för timer"), false, () => location.hash = "#snus"));
  // Mat
  const food = eventsOn(k, "food");
  grid.append(tile("🍽️", "Mat & dryck", food.length + " loggade idag", "Kaffestopp " + S().coffeeStop, false, () => A.food()));
  // Symtom
  const sy = eventsOn(k, "sym");
  grid.append(tile("😣", "Symtom", sy.length ? sy.length + " idag" : "Inga idag", "Logga när du får ont", false, A.symptom));
  root.append(h("h3", { class: "sect" }, "Idag – tryck för att fylla i"), grid);

  /* --- Nedräkningar --- */
  const chip = (icon, label, ts) => {
    const left = ts - Date.now();
    return h("div", { class: "cd" + (left <= 0 ? " passed" : left < 3600000 ? " soon" : "") },
      h("div", { class: "cdi" }, icon), h("div", null, h("div", { class: "cdl" }, label + " " + hm(ts)), h("div", { class: "cdv" }, left <= 0 ? "passerat" : "om " + fmtDur(left / 60000))));
  };
  root.append(h("div", { class: "cds" }, chip("☕", "Kaffestopp", coffeeStopTs(now)), chip("🍽️", "Matstopp", mealStopTs(now)), chip("🛏️", "Läggdags", bedTs(now))));

  /* --- Dagens logg --- */
  const evs = eventsOn(k).slice(-6).reverse();
  const lg = h("div", { class: "card" }, h("h2", null, "Senast loggat idag"));
  if (!evs.length) lg.append(h("p", { class: "small" }, "Inget loggat än idag."));
  evs.forEach(e => lg.append(h("button", { class: "logrow", onclick: () => A.editEvent(e) }, h("span", { class: "tltime" }, hm(e.ts)), h("span", { class: "tltext" }, (ICON[e.t] || "•") + " " + describe(e)), h("span", { class: "small" }, "✏️"))));
  if (evs.length) lg.append(h("div", { class: "small mt" }, "Tryck på en rad för att ändra den."));
  lg.append(h("a", { href: "#oversikt", class: "linkbtn" }, "Visa hela dagboken →"));
  root.append(lg);

  /* --- Varningssignaler --- */
  root.append(h("details", { class: "card warncard" },
    h("summary", null, "⚠️ När ska jag söka vård?"),
    h("div", { html: `
      <p><b>Ring 112</b> vid bröstsmärta med andnöd, kallsvett, illamående eller smärta som strålar ut i arm, käke eller rygg. Även vid svullnad i tunga/svalg eller andningsbesvär.</p>
      <p><b>Kontakta vårdcentralen / 1177</b> om maten fastnar när du sväljer, du går ner i vikt utan att försöka, kräks blod eller kaffesumpsliknande, får svart avföring, om besvären inte blir bättre trots behandlingen – eller om blodtrycket ligger på 180/110 eller högre.</p>
      <p class="d"><b>Allergi:</b> ${(S().allergies || "–").replace(/[<>&]/g, "")}.</p>` })));
  updateMini();
}

function item(icon, title, body, btns, col) {
  return h("div", { class: "todoitem" },
    h("div", { class: "ti" }, icon),
    h("div", { class: "tt" }, h("b", null, title), h("div", { class: "small" }, body)),
    h("div", { class: "tb" + (col ? " col" : "") }, ...btns.map(([t, fn, c]) => h("button", { class: "mini " + (c || ""), onclick: fn }, t))));
}
function tile(icon, title, value, sub, attention, fn) {
  return h("button", { class: "tile" + (attention ? " attn" : ""), onclick: fn },
    h("div", { class: "tileh" }, h("span", { class: "tilei" }, icon), h("span", { class: "tilet" }, title)),
    h("div", { class: "tilev" }, value),
    h("div", { class: "tiles2" }, sub),
    attention ? h("span", { class: "dotattn" }) : null);
}

/** Uppdaterar mini-timern varje sekund */
export function updateMini() {
  const el = document.getElementById("miniTimer"); if (!el) return;
  const t = timer(); if (!t) { el.remove(); return; }
  const left = Math.max(0, t.end - Date.now());
  const mm = String(Math.floor(left / 60000)).padStart(2, "0"), ss = String(Math.floor(left % 60000 / 1000)).padStart(2, "0");
  el.className = "minitimer " + (t.mode === "in" ? (left ? "in" : "over") : (left ? "pause" : "free"));
  el.textContent = t.mode === "in" ? (left ? "🟠 Prilla inne · " + mm + ":" + ss + " kvar – tryck för timern" : "🔴 Dags att spotta ut! Tryck här")
    : t.eod ? "🌙 Inga fler nikotinprillor idag – nikotinfritt går bra" : (left ? "🔵 Paus · " + mm + ":" + ss + " kvar" : "🟢 Nikotinprilla ok nu");
}
