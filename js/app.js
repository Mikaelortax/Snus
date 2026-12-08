// Startpunkt: routing, banner, sekundloop, påminnelser
import { load, S, st, save, getDayOf } from "./store.js";
import { $, dk, h, pad, hm } from "./util.js";
import { zoneAt, zoneRange, ZONE_META, zoneProduct, streak, timer, dueItems, mealStopTs, coffeeStopTs, startPause } from "./logic.js";
import { registerSW, notify, playSound, vibrate, ensureAudio, setWakeLock, toast, modal, closeModal } from "./ui.js";
import * as A from "./actions.js";
import { renderSnus, updateTimer, setSnusRerender } from "./views/snus.js";
import { renderHome, updateMini, setHomeRerender } from "./views/home.js";
import { setDiaryRerender } from "./views/diary.js";
import { setStatsRerender } from "./views/stats.js";
import { renderOverview, setOverviewRerender } from "./views/overview.js";
import { renderSleep, setSleepRerender } from "./views/sleep.js";
import { renderReport } from "./views/report.js";
import { renderSettings, setSettingsRerender } from "./views/settings.js";

load();
registerSW();

const VIEWS = {
  hem: { title: "Hem", render: renderHome },
  snus: { title: "Snus", render: renderSnus },
  oversikt: { title: "Översikt", render: renderOverview },
  somn: { title: "Sömn", render: renderSleep },
  lakare: { title: "Till läkaren", render: renderReport },
  installningar: { title: "Inställningar", render: renderSettings }
};
const ALIAS = { idag: "hem", dagbok: "oversikt", statistik: "oversikt", rapport: "lakare" };
const current = () => { let v = (location.hash || "#hem").slice(1); v = ALIAS[v] || v; return v in VIEWS ? v : "hem"; };

function render() {
  const v = current();
  const root = $("#view");
  const y = window.scrollY;
  VIEWS[v].render(root);
  document.querySelectorAll("nav.tabs a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + v));
  $("#pageTitle").textContent = VIEWS[v].title;
  $("#gear").classList.toggle("on", v === "installningar");
  renderBanner();
  window.scrollTo(0, y);
}
[A.setRerender, setSnusRerender, setHomeRerender, setDiaryRerender, setStatsRerender, setOverviewRerender, setSleepRerender, setSettingsRerender].forEach(f => f(render));

/* ---------- Stora plus-knappen: allt som går att logga ---------- */
const LOG_ITEMS = [
  ["😣", "Fick ont / symtom", "Bröstsmärta, sväljsmärta, sura uppstötningar…", A.symptom],
  ["💊", "Medicin", "Omeprazol, Desloratadin, Novalucol, Galieve, Alvedon…", A.medPicker],
  ["🩺", "Blodtryck", "Två mätningar, 1 min mellanrum", A.bp],
  ["🔴", "Utslag", "Nässelutslag – när, var, klåda, utlösare", A.hives],
  ["😴", "Sömndagbok", "Hur du sov i natt – fylls i på morgonen", () => A.sleepDiary()],
  ["🌙", "Kvällsavstämning", "Hur dagen och kvällen var – fyll i innan du sover", () => A.evening()],
  ["🍽️", "Mat & dryck", "Måltid, mellanmål eller dryck", () => A.food()],
  ["☕", "Kaffe (snabb)", "Loggar en kopp direkt", () => A.quickDrink("Kaffe")],
  ["🟫", "Prilla", "Gå till snusräknaren och timern", () => { location.hash = "#snus"; }],
  ["🫁", "Sug", "Andas 2 minuter istället för en prilla", A.craving],
  ["📝", "Anteckning", "Allt annat – t.ex. samtal med vården", A.note]
];
function openLogMenu() {
  ensureAudio();
  const list = h("div", { class: "logmenu" }, ...LOG_ITEMS.map(([i, t, d, fn]) =>
    h("button", { class: "logitem", onclick: () => { closeModal(undefined); setTimeout(fn, 50); } },
      h("span", { class: "li" }, i), h("span", null, h("b", null, t), h("span", { class: "small" }, d)))));
  modal("Vad vill du logga?", list, [{ text: "Stäng", value: false }]);
}
$("#logBtn").addEventListener("click", openLogMenu);
$("#gear").addEventListener("click", () => { location.hash = current() === "installningar" ? "#hem" : "#installningar"; });

/* ---------- Introduktion första gången ---------- */
export function showIntro() {
  modal("👋 Välkommen till SnusKoll", `
    <div class="intro">
      <p><b>🏠 Hem</b> – det viktigaste för idag. Rutor för sömn, mediciner, blodtryck, utslag och kvällskoll. <b>Tryck på en ruta</b> för att fylla i eller ändra.</p>
      <p><b>➕ Den gröna knappen</b> i mitten – här loggar du allt: symtom, medicin, blodtryck, utslag, mat, sömn…</p>
      <p><b>🟫 Snus</b> – räknare, 35/30-minuterstimer och lagret av Knox Xtra Stark.</p>
      <p><b>📊 Översikt</b> – dagbok (allt du loggat, kan ändras i efterhand) och statistik.</p>
      <p><b>🩺 Läkare</b> – en kort rapport till vårdcentralen där du väljer vad som ska med.</p>
      <p><b>⚙️</b> uppe till höger – tider, mediciner, allergier och backup.</p>
      <p class="small">Tips: tryck "Aktivera notiser" under ⚙️ så får du påminnelser.</p>
    </div>`, [{ text: "Kom igång", value: true, cls: "b-primary" }]).then(() => { st().seenIntro = true; save(); });
}
window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });

function renderBanner() {
  const now = new Date(), z = zoneAt(now), p = zoneProduct(z), meta = ZONE_META[z];
  document.documentElement.style.setProperty("--accent", meta.color);
  document.querySelector('meta[name="theme-color"]').setAttribute("content", meta.color);
  $("#zoneName").textContent = meta.name + " · " + zoneRange(z);
  const tmp = S().products.find(q => q.temp && q.zone === z && q.stockLeft > 0 && (!q.until || now.getHours() * 60 + now.getMinutes() < +q.until.slice(0, 2) * 60 + +q.until.slice(3)));
  if (tmp) $("#zoneSub").textContent = tmp.name + " (lager, till " + tmp.until + ") · max " + tmp.max + " st · sedan " + (p ? p.name : "");
  else $("#zoneSub").textContent = z === "evening" ? "Grönt läge · bara nikotinfritt till " + S().zones.morningStart : (p ? p.name + (p.max ? " · max " + p.max + " st" : "") : "");
  $("#clock").textContent = pad(now.getHours()) + ":" + pad(now.getMinutes());
  const s = streak();
  $("#streakNum").textContent = s.n + " " + (s.n === 1 ? "dag" : "dagar") + (s.current === true ? " · ikväll ✅" : s.current === "exc" ? " · ikväll ⚑ undantag" : s.current === false ? " · ikväll ❌" : "");
}

/* ---------- Sekundloop ---------- */
let lastDate = dk(), lastZone = zoneAt(new Date()), lastMin = -1;
function tick() {
  const now = new Date();
  // Timeralarm
  const t = timer();
  if (t && !t.fired && Date.now() >= t.end) {
    t.fired = true; save();
    playSound("done");
    if (t.mode === "in" && t.capped) { vibrate([500, 200, 500, 200, 500]); notify("🌙 Spotta ut – kvällszonen börjar", "Från nu bara nikotinfritt. Tryck för att bekräfta.", "timer"); }
    else if (t.mode === "pause" && t.eod) { /* kvällszonsnotisen skickas redan vid zonbytet */ }
    else if (t.mode === "in") { vibrate([500, 200, 500, 200, 500]); notify("⏰ Spotta ut prillan", (t.min || S().inMin) + " minuter har gått. Tryck för att starta pausen.", "timer"); }
    else { vibrate([300, 150, 300]); notify("✅ Nikotinprilla ok nu", "Känn efter om du behöver – en nikotinfri går också bra.", "timer"); }
    if (current() === "hem" || current() === "snus") render();
  }
  // I kvällszonen finns ingen paus – nikotinfritt gäller till morgonen
  if (t && t.mode === "pause" && zoneAt(new Date()) === "evening") { st().timer = null; save(); if (current() === "snus" || current() === "hem") render(); }
  // Glömde trycka "spottat ut" → pausen räknas från när prillan skulle ut (efter 10 min marginal)
  if (t && t.mode === "in" && Date.now() > t.end + 10 * 60000) { startPause(t.end); if (current() === "snus" || current() === "hem") render(); }
  setWakeLock(S().wakeLock && !!t && Date.now() < t.end + 5 * 60000);

  if (dk() !== lastDate) { lastDate = dk(); toast("🌅 Ny dag – dagens räkning börjar om"); render(); }
  else if (zoneAt(now) !== lastZone) {
    lastZone = zoneAt(now); render();
    if (lastZone === "evening") { playSound("remind"); notify("🌙 Kvällszon börjar", "Från nu: bara nikotinfritt. Skydda sömnen och magmunnen.", "zone"); }
  }
  if (current() === "snus") updateTimer();
  if (current() === "hem") updateMini();

  if (now.getMinutes() !== lastMin) {
    lastMin = now.getMinutes();
    checkReminders(now);
    renderBanner();
    if (current() === "hem" && !document.getElementById("modal").classList.contains("show")) render();
  }
}
setInterval(tick, 1000);

/* ---------- Påminnelser (notis en gång per sak och dag) ---------- */
function checkReminders(now) {
  const day = getDayOf(dk(now));
  const fire = (key, title, body) => {
    if (day.notified[key]) return;
    day.notified[key] = Date.now(); save();
    playSound("remind"); vibrate([200, 100, 200]);
    notify(title, body, key);
  };
  dueItems(now).forEach(it => fire(it.key, it.icon + " " + it.title, it.body));
  const n = now.getTime();
  const cs = coffeeStopTs(now), ms = mealStopTs(now);
  if (n >= cs && n < cs + 30 * 60000) fire("coffee:" + dk(cs), "☕ Kaffestopp", "Inget mer kaffe idag – för sömnens och magens skull.");
  if (n >= ms - 15 * 60000 && n < ms + 30 * 60000) fire("meal:" + dk(ms), "🍽️ Matstopp om en stund", "Sista maten nu – sedan inget ätande, kaffe eller kolsyra före läggdags.");
  const fu = st().followup;
  if (fu && n >= fu.due) fire("fu:" + fu.symId + ":" + fu.due, "❓ Har smärtan släppt?", "Öppna appen och svara – det blir bra data för vårdcentralen.");
}

document.addEventListener("visibilitychange", () => { if (!document.hidden) { ensureAudio(); tick(); render(); } });
document.addEventListener("touchstart", ensureAudio, { once: true, passive: true });
document.addEventListener("click", ensureAudio, { once: true });
$("#modal").addEventListener("click", e => { if (e.target.id === "modal") { /* tryck utanför stänger inte – undvik misstag */ } });

render();
tick();
if (!st().seenIntro) setTimeout(showIntro, 400);
