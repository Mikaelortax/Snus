// Vy: Översikt – flikar för Dagbok och Statistik
import { h } from "../util.js";
import { renderDiary } from "./diary.js";
import { renderStats } from "./stats.js";

let sub = "dagbok";
let rerender = () => { };
export function setOverviewRerender(fn) { rerender = fn; }

export function renderOverview(root) {
  root.innerHTML = "";
  root.append(h("div", { class: "seg big" },
    h("button", { class: sub === "dagbok" ? "on" : "", onclick: () => { sub = "dagbok"; rerender(); } }, "📖 Dagbok"),
    h("button", { class: sub === "statistik" ? "on" : "", onclick: () => { sub = "statistik"; rerender(); } }, "📈 Statistik")));
  const box = h("div");
  root.append(box);
  (sub === "dagbok" ? renderDiary : renderStats)(box);
}
export function overviewSub(s) { sub = s; }
