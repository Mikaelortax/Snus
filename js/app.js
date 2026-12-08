// Startpunkt: routing, banner, sekundloop, påminnelser
import { load, S, st, save, getDayOf } from "./store.js";
import { $, dk, h, pad, hm } from "./util.js";
import { zoneAt, zoneRange, ZONE_META, zoneProduct, streak, timer, dueItems, mealStopTs, coffeeStopTs } from "./logic.js";
import { registerSW, notify, playSound, vibrate, ensureAudio, setWakeLock, toast } from "./ui.js";
import { setRerender } from "./actions.js";
import { renderToday, updateTimer, setTodayRerender } from "./views/today.js";
import { renderDiary, setDiaryRerender } from "./views/diary.js";
import { renderStats, setStatsRerender } from "./views/stats.js";
import { renderReport } from "./views/report.js";
import { renderSettings, setSettingsRerender } from "./views/settings.js";

load();
registerSW();

const VIEWS = {
  idag: { title: "Idag", render: renderToday },
  dagbok: { title: "Dagbok", render: renderDiary },
  statistik: { title: "Statistik", render: renderStats },
  rapport: { title: "Rapport", render: renderReport },
  installningar: { title: "Inställningar", render: renderSettings }
};
const current = () => (location.hash || "#idag").slice(1) in VIEWS ? (location.hash || "#idag").slice(1) : "idag";

function render() {
  const v = current();
  const root = $("#view");
  const y = window.scrollY;
  VIEWS[v].render(root);
  document.querySelectorAll("nav.tabs a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + v));
  renderBanner();
  window.scrollTo(0, y);
}
[setRerender, setTodayRerender, setDiaryRerender, setStatsRerender, setSettingsRerender].forEach(f => f(render));
window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });

function renderBanner() {
  const now = new Date(), z = zoneAt(now), p = zoneProduct(z), meta = ZONE_META[z];
  document.documentElement.style.setProperty("--accent", meta.color);
  document.querySelector('meta[name="theme-color"]').setAttribute("content", meta.color);
  $("#zoneName").textContent = meta.name + " · " + zoneRange(z);
  const tmp = S().products.find(q => q.temp && q.zone === z && q.stockLeft > 0 && (!q.until || now.getHours() * 60 + now.getMinutes() < +q.until.slice(0, 2) * 60 + +q.until.slice(3)));
  if (tmp) $("#zoneSub").textContent = tmp.name + " (lager, till " + tmp.until + ") · max " + tmp.max + " st · sedan " + (p ? p.name : "");
  else $("#zoneSub").textContent = z === "evening" ? "Grönt läge · endast " + (p ? p.name : "nikotinfritt") + " (0 mg)" : (p ? p.name + (p.max ? " · max " + p.max + " st" : "") : "");
  $("#clock").textContent = pad(now.getHours()) + ":" + pad(now.getMinutes());
  const s = streak();
  $("#streakNum").textContent = s.n + " " + (s.n === 1 ? "dag" : "dagar") + (s.current === true ? " · ikväll ✅" : s.current === false ? " · ikväll ❌" : "");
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
    if (t.mode === "in") { vibrate([500, 200, 500, 200, 500]); notify("⏰ Spotta ut prillan", (t.min || S().inMin) + " minuter har gått. Tryck för att starta pausen.", "timer"); }
    else { vibrate([300, 150, 300]); notify("✅ Pausen är slut", "Känn efter om du verkligen behöver en till.", "timer"); }
    if (current() === "idag") render();
  }
  setWakeLock(S().wakeLock && !!t && Date.now() < t.end + 5 * 60000);

  if (dk() !== lastDate) { lastDate = dk(); toast("🌅 Ny dag – dagens räkning börjar om"); render(); }
  else if (zoneAt(now) !== lastZone) {
    lastZone = zoneAt(now); render();
    if (lastZone === "evening") { playSound("remind"); notify("🌙 Kvällszon börjar", "Från nu: bara nikotinfritt. Skydda sömnen och magmunnen.", "zone"); }
  }
  if (current() === "idag") updateTimer();

  if (now.getMinutes() !== lastMin) {
    lastMin = now.getMinutes();
    checkReminders(now);
    renderBanner();
    if (current() === "idag" && !document.getElementById("modal").classList.contains("show")) render();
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
