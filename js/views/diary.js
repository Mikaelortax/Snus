// Vy: Dagbok – allt som loggats en viss dag, med möjlighet att ändra tid eller ta bort
import { st, save, eventsOn, delEvent, updEvent } from "../store.js";
import { dk, h, hm, addDk, fmtDate, fmtNum, fmtDur, toLocalInput, fromLocalInput } from "../util.js";
import { product, sleepCalc, bpLevel } from "../logic.js";
import { symLabel } from "../actions.js";
import * as A from "../actions.js";
import { confirmBox, formModal } from "../ui.js";

let cur = null;
let rerender = () => { };
export function setDiaryRerender(fn) { rerender = fn; }

export const ICON = { snus: "🟫", craving: "🫁", med: "💊", sym: "😣", food: "🍽️", bp: "🩺", hives: "🔴", note: "📝", phase: "🏁" };

/** Text för en händelse (används även i rapporten) */
export function describe(e) {
  switch (e.t) {
    case "snus": { const p = product(e.p); return p.name + " (" + fmtNum(e.mg) + " mg)"; }
    case "craving": return "Sug" + (e.ok === true ? " – klarade mig utan prilla 💪" : e.ok === false ? " – tog prilla" : "");
    case "med": return e.name + (e.dose ? " " + e.dose : "");
    case "sym": return (e.kinds || [e.kind]).map(symLabel).join(", ") + " · " + e.sev + "/5" + (e.end ? " · släppte efter " + fmtDur((e.end - e.ts) / 60000) : " · pågår") + (e.note ? " · " + e.note : "");
    case "food": return ({ meal: "Måltid", snack: "Mellanmål", drink: "Dryck" }[e.cat] || "Mat") + (e.what ? ": " + e.what : "") + (e.items?.length ? " [" + e.items.join(", ") + "]" : "") + (e.size && e.size !== "Normal" && e.cat !== "drink" ? " · " + e.size.toLowerCase() + " portion" : "");
    case "bp": { const l = bpLevel(e.sys, e.dia); return e.sys + "/" + e.dia + (e.pulse ? " puls " + e.pulse : "") + (e.arm ? " · " + e.arm.toLowerCase() + " arm" : "") + (l === "high" ? " ⚠️" : l === "danger" ? " 🚨" : "") + (e.note ? " · " + e.note : ""); }
    case "hives": return "Utslag " + e.sev + "/5, klåda " + (e.itch ?? "–") + "/5" + (e.areas?.length ? " · " + e.areas.join(", ") : "") + (e.swell?.length ? " · svullnad: " + e.swell.join(", ") : "") + (e.trigger?.length ? " · utlösare: " + e.trigger.join(", ") : "") + (e.end ? " · varade " + fmtDur((e.end - e.ts) / 60000) : " · pågår") + (e.note ? " · " + e.note : "");
    case "note": return e.text;
    case "phase": return "Ny fas: " + e.name;
    default: return e.t;
  }
}

export function renderDiary(root) {
  cur = cur || dk();
  root.innerHTML = "";
  const isToday = cur === dk();
  root.append(h("div", { class: "datenav" },
    h("button", { onclick: () => { cur = addDk(cur, -1); rerender(); } }, "‹"),
    h("div", null, h("b", null, isToday ? "Idag" : fmtDate(cur)), h("div", { class: "small" }, cur)),
    h("button", { disabled: isToday, onclick: () => { cur = addDk(cur, 1); rerender(); } }, "›")));

  const day = st().days[cur] || {};
  // Sömn (natten som började denna dag)
  const sc = sleepCalc(day.sleep);
  const prevSleep = st().days[addDk(cur, -1)]?.sleep, psc = sleepCalc(prevSleep);
  const sum = h("div", { class: "card" }, h("h2", null, "Översikt"));
  sum.append(h("div", { class: "kv" }, h("span", null, "😴 Sömn natten före"),
    h("span", null, prevSleep ? (psc ? fmtDur(psc.tst) + " sömn · somnade på " + fmtDur(prevSleep.latency) + " · kvalitet " + (prevSleep.quality ?? "–") + "/5" : "ifylld") : "–"),
    h("button", { class: "mini", onclick: () => A.sleepDiary(addDk(cur, -1)) }, prevSleep ? "Ändra" : "Fyll i")));
  sum.append(h("div", { class: "kv" }, h("span", null, "🌙 Kvällsavstämning"),
    h("span", null, day.eve ? "reflux " + (day.eve.reflux ?? "–") + "/5 · stress " + (day.eve.stress ?? "–") + "/5 · form " + (day.eve.mood ?? "–") + "/5" : "–"),
    h("button", { class: "mini", onclick: () => A.evening(cur) }, day.eve ? "Ändra" : "Fyll i")));
  sum.append(h("div", { class: "kv" }, h("span", null, "😴 Sömn natten efter"),
    h("span", null, day.sleep ? (sc ? fmtDur(sc.tst) + " sömn · somnade på " + fmtDur(day.sleep.latency) : "ifylld") : "–"),
    h("button", { class: "mini", onclick: () => A.sleepDiary(cur) }, day.sleep ? "Ändra" : "Fyll i")));
  root.append(sum);

  const evs = eventsOn(cur);
  const card = h("div", { class: "card" }, h("h2", null, "Tidslinje (" + evs.length + ")"));
  if (!evs.length) card.append(h("p", { class: "small" }, "Inget loggat den här dagen."));
  const ul = h("ul", { class: "timeline" });
  evs.slice().reverse().forEach(e => {
    ul.append(h("li", { class: "tl-" + e.t },
      h("span", { class: "tltime" }, hm(e.ts)),
      h("span", { class: "tlicon" }, ICON[e.t] || "•"),
      h("span", { class: "tltext" }, describe(e)),
      h("span", { class: "tlbtns" },
        h("button", { title: "Ändra tid", onclick: async () => {
          const v = await formModal("Ändra tid", [{ k: "ts", label: "Ny tid", type: "datetime", value: e.ts }].concat(
            e.t === "note" ? [{ k: "text", label: "Text", type: "textarea", value: e.text }] : []));
          if (!v) return;
          const patch = { ts: v.ts }; if (e.t === "note") patch.text = v.text;
          if (e.end && v.ts > e.end) patch.end = null;
          updEvent(e.id, patch); rerender();
        } }, "🕑"),
        h("button", { title: "Ta bort", onclick: async () => { if (await confirmBox("Ta bort?", "<p>" + describe(e) + " kl. " + hm(e.ts) + "</p>", "Ta bort", "Avbryt", true)) { delEvent(e.id); rerender(); } } }, "✕"))));
  });
  card.append(ul);
  root.append(card);
  root.append(h("p", { class: "small center" }, "Glömt att logga något? Använd snabbloggen – alla formulär har ett tidsfält du kan ändra i efterhand."));
}
export function diaryGoTo(k) { cur = k; }
