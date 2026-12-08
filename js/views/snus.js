// Vy: Snus – bara nikotinet har regler, nikotinfritt är alltid ok
import { S, st, save, getDayOf, eventsOn, getEvent } from "../store.js";
import { dk, h, hm, fmtNum, fmtDur, esc, addDk, mod, hmToMin } from "../util.js";
import { fmtDate } from "../util.js";
import { nextMorningTs, pauseReachesEvening, caffeineProducts, nicFree, pauseNow, nextPauseStep, prodRange, inStock, zoneAt, zoneRange, ZONE_META, timer, startPause, stopTimer, snusDay, dueItems, mealStopTs, coffeeStopTs, bedTs, med, snusDay as sd } from "../logic.js";
import * as A from "../actions.js";
import { confirmBox, toast, playSound, setWakeLock, wakeLockSupported, ensureAudio } from "../ui.js";

const RING = 2 * Math.PI * 92;

export function renderSnus(root) {
  const k = dk(), now = new Date(), z = zoneAt(now);
  root.innerHTML = "";
  const t = timer(), sn = snusDay(k);
  const nf = nicFree(), nfCount = sn.events.filter(e => e.mg === 0).length, nicCount = sn.count - nfCount;
  const pm = pauseNow(), step = nextPauseStep();

  /* --- Status: när får jag ta nästa nikotinprilla? --- */
  let stTitle, stSub, stCls;
  if (z === "evening" && !(t && t.mode === "in" && Date.now() < t.end)) { stTitle = "🌙 Nikotinpaus till " + S().zones.morningStart; stSub = "Kvällszon – nikotinfritt går bra när du vill. Nikotin nu stör sömnen och magmunnen."; stCls = "s-eve"; }
  else if (t && t.mode === "in" && Date.now() < t.end) {
    stTitle = "🟠 Nikotinprilla inne"; stCls = "s-in";
    stSub = "Spotta ut senast " + hm(t.end) + (t.capped ? " (då börjar kvällszonen)" : "") + ". " +
      (pauseReachesEvening(t.end) ? "Det är dagens sista nikotinprilla – sedan bara nikotinfritt." : "Sedan " + pm + " min paus.");
  }
  else if (t && t.mode === "in") { stTitle = "🔴 Dags att spotta ut!"; stSub = "Tryck på knappen nedan när du spottat."; stCls = "s-over"; }
  else if (t && t.mode === "pause" && t.eod) { stTitle = "🌙 Dagens sista nikotinprilla är tagen"; stSub = "Kvällszonen börjar " + S().zones.eveningStart + " – nikotinfritt går bra när du vill."; stCls = "s-eve"; }
  else if (t && t.mode === "pause" && Date.now() < t.end) { stTitle = "⏳ Nästa nikotinprilla tidigast " + hm(t.end); stSub = "Nikotinfritt går bra när du vill."; stCls = "s-pause"; }
  else { stTitle = "✅ Nikotinprilla ok nu"; stSub = "Känn efter först – kanske räcker en nikotinfri?"; stCls = "s-ok"; }
  root.append(h("div", { class: "card status " + stCls }, h("div", { class: "stt" }, stTitle), h("div", { class: "sts" }, stSub),
    stCls === "s-eve" ? null : h("div", { class: "small mt" }, "Paus mellan nikotinprillor: " + pm + " min" + (step ? " · ökar till " + step.min + " min " + fmtDate(step.k) : ""))));

  /* --- Nikotinfritt – alltid ok --- */
  if (nf) root.append(h("button", { class: "nfbtn", onclick: () => A.addSnus(nf.id) },
    h("span", { class: "nfi" }, "🟢"),
    h("span", { class: "nft" }, h("b", null, "Nikotinfri prilla"), h("span", null, "Alltid ok – ingen timer · idag " + nfCount + " st")),
    h("span", { class: "nfp" }, "+")));

  /* --- Koffeinprillor (Cafero) – före kaffestopp --- */
  caffeineProducts().forEach(cp => {
    const n = sn.byP[cp.id] || 0, late = Date.now() >= coffeeStopTs(now);
    root.append(h("button", { class: "nfbtn caf" + (late ? " late" : ""), onclick: () => A.addSnus(cp.id) },
      h("span", { class: "nfi" }, "☕"),
      h("span", { class: "nft" }, h("b", null, cp.name), h("span", null, cp.caffeine + " mg koffein · " + (late ? "kaffestopp passerat " + S().coffeeStop : "ok fram till " + S().coffeeStop) + " · idag " + n + " st")),
      h("span", { class: "nfp" }, "+")));
  });

  /* --- Timer (bara nikotin) --- */
  const tc = h("div", { class: "card timer", id: "timerCard" },
    h("div", { class: "timerstate", id: "timerState" }),
    h("div", { class: "ringwrap", html: `<svg width="200" height="200" viewBox="0 0 210 210"><circle cx="105" cy="105" r="92" fill="none" stroke="#262b35" stroke-width="14"/><circle id="ring" cx="105" cy="105" r="92" fill="none" stroke="var(--accent)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/></svg><div class="ringtext"><div class="t" id="timerText">--:--</div><div class="l" id="timerLabel"></div></div>` }),
    h("button", { class: "bigbtn spit", id: "spitBtn", onclick: () => { ensureAudio(); startPause(); playSound("click"); toast(timer()?.eod ? "Utspottad – det var dagens sista nikotinprilla 🌙" : "Utspottad – nästa nikotinprilla om " + pauseNow() + " min"); rerender(); } }, "Spottat ut nikotinprillan"),
    h("div", { class: "rowbtns" },
      h("button", { id: "cancelBtn", onclick: async () => { if (await confirmBox("Avbryta timern?", "<p>Loggade prillor påverkas inte.</p>", "Ja, avbryt", "Nej", true)) { stopTimer(); rerender(); } } }, "Avbryt timer"),
      wakeLockSupported() ? h("button", { id: "wlBtn", class: S().wakeLock ? "on" : "", onclick: () => { S().wakeLock = !S().wakeLock; save(); setWakeLock(S().wakeLock && !!timer()); rerender(); } }, (S().wakeLock ? "☀️ Skärm tänd: PÅ" : "☀️ Håll skärm tänd")) : null));
  root.append(tc);

  /* --- Nikotinprillor --- */
  const pc = h("div", { class: "card" }, h("h2", null, "Nikotinprillor – " + nicCount + " idag"));
  S().products.forEach(p => {
    if (p.mg === 0) return;
    if (!inStock(p) && !(sn.byP[p.id])) return; // slut och inget idag → dölj
    const cnt = sn.byP[p.id] || 0, pct = p.max ? Math.min(100, cnt / p.max * 100) : 0;
    const tempNow = p2 => p2.temp && p2.zone === z && inStock(p2) && (!p2.until || mod(now) < hmToMin(p2.until));
    const isNow = S().products.some(tempNow) ? tempNow(p) : (p.zone === z && inStock(p));
    pc.append(h("div", { class: "prod" + (isNow ? " active" : "") + (inStock(p) ? "" : " empty"), style: { "--pc": p.color } },
      h("div", { class: "dot" }),
      h("div", { class: "info" },
        h("div", { class: "name" }, p.name),
        h("div", { class: "meta" }, fmtNum(p.mg) + " mg · " + prodRange(p) + " · " + (p.max ? "max " + p.max + " st" : "fritt") + (p.inMin && p.inMin !== S().inMin ? " · " + p.inMin + " min inne" : "")),
        p.max ? h("div", { class: "bar" }, h("i", { class: cnt > p.max ? "over" : "", style: { width: pct + "%" } })) : null,
        p.stockLeft != null ? h("div", { class: "stock" }, inStock(p) ? "📦 Lager: " + p.stockLeft + " prillor kvar (≈ " + fmtNum(p.stockLeft / (p.perCan || 24), 1) + " dosor)" : "📦 Lagret är slut ✅") : null),
      h("div", { class: "count" }, String(cnt)),
      h("button", { class: "plus", "aria-label": "Lägg till " + p.name, onclick: () => A.addSnus(p.id) }, "+")));
  });
  pc.append(h("button", { class: "bigbtn crave", onclick: A.craving }, "🫁 Sug – hjälp mig vänta"));
  root.append(pc);

  /* --- Dagens siffror --- */
  const saved = Math.max(0, S().oldLevelMg - sn.mg), pct = Math.round(saved / S().oldLevelMg * 100);
  const medsToday = eventsOn(k, "med");
  root.append(h("div", { class: "card" }, h("h2", null, "Idag"),
    h("div", { class: "stats" },
      h("div", { class: "stat" }, h("div", { class: "v" }, nicCount + " + " + nfCount), h("div", { class: "k" }, "nikotin + nikotinfria")),
      h("div", { class: "stat" }, h("div", { class: "v" }, fmtNum(sn.mg)), h("div", { class: "k" }, "mg nikotin")),
      h("div", { class: "stat good" }, h("div", { class: "v" }, fmtNum(saved)), h("div", { class: "k" }, "mg sparat"))),
    h("div", { class: "savebar" }, h("i", { style: { width: pct + "%" } })),
    h("div", { class: "small" }, sn.mg > S().oldLevelMg ? "Över din gamla nivå (" + S().oldLevelMg + " mg)." : pct + " % mindre nikotin än din gamla nivå (" + S().oldLevelMg + " mg/dag)."),
    medsToday.length ? h("div", { class: "small mt" }, "💊 " + medsToday.map(m => m.name + " " + hm(m.ts)).join(" · ")) : null));

  /* --- Checklista --- */
  const day = getDayOf(k);
  const cl = h("div", { class: "card" }, h("h2", null, "Vanor idag"));
  let n = 0;
  S().checks.forEach(c => {
    const on = !!day.checks[c.id]; if (on) n++;
    cl.append(h("div", { class: "check" + (on ? " done" : ""), onclick: () => { day.checks[c.id] = !on; save(); rerender(); } }, h("div", { class: "box" }), h("div", { class: "lbl" }, c.text)));
  });
  cl.append(h("div", { class: "small mt" }, n === S().checks.length ? "✅ Alla klara!" : n + " av " + S().checks.length + " klara"));
  root.append(cl);

  /* --- Förslag att sänka maxmål --- */
  const tip = taperTip();
  if (tip) root.append(tip);

  updateTimer();
}

let rerender = () => { };
export function setSnusRerender(fn) { rerender = fn; }

/** Föreslår att sänka maxmålet om du hållit dig under det 7 dagar i rad */
function taperTip() {
  const s = S();
  if (s.tipSnoozeUntil && dk() < s.tipSnoozeUntil) return null;
  for (const p of s.products) {
    if (!p.max || p.max <= 1 || p.mg === 0 || p.temp) continue;
    let ok = 0;
    for (let i = 1; i <= 7; i++) {
      const kk = addDk(dk(), -i), c = sd(kk);
      if (!st().days[kk] && !c.count) break;
      if ((c.byP[p.id] || 0) <= p.max - 1) ok++; else break;
    }
    if (ok === 7) {
      return h("div", { class: "card tip" },
        h("b", null, "🎯 Dags att trappa ner?"),
        h("p", { class: "small" }, "Du har tagit högst " + (p.max - 1) + " st " + p.name + " per dag hela senaste veckan. Vill du sänka maxmålet från " + p.max + " till " + (p.max - 1) + "?"),
        h("div", { class: "rowbtns" },
          h("button", { class: "on", onclick: () => { p.max--; save(); toast("Maxmål för " + p.name + " är nu " + p.max); rerender(); } }, "Sänk till " + (p.max - 1)),
          h("button", { onclick: () => { s.tipSnoozeUntil = addDk(dk(), 7); save(); rerender(); } }, "Inte nu")));
    }
  }
  return null;
}

/** Uppdaterar bara timern (körs varje sekund) */
export function updateTimer() {
  const ring = document.getElementById("ring"); if (!ring) return;
  const t = timer(), now = Date.now();
  const txt = document.getElementById("timerText"), lbl = document.getElementById("timerLabel"), stEl = document.getElementById("timerState");
  const spit = document.getElementById("spitBtn"), cancel = document.getElementById("cancelBtn");
  if (!t || (t.mode === "pause" && zoneAt(new Date()) === "evening")) {
    spit.disabled = true; spit.classList.remove("pulse"); cancel.disabled = true;
    if (zoneAt(new Date()) === "evening") {
      // Nattpaus: nedräkning till morgonen
      const end = nextMorningTs();
      const evS = end - ((hmToMin(S().zones.morningStart) - hmToMin(S().zones.eveningStart) + 1440) % 1440) * 60000;
      const left = Math.max(0, end - Date.now()), total = end - evS;
      ring.style.stroke = "var(--evening)"; ring.style.strokeDashoffset = RING * (1 - left / total);
      stEl.textContent = "🌙 Nikotinpaus till " + S().zones.morningStart;
      txt.textContent = Math.floor(left / 3600000) + ":" + String(Math.floor(left % 3600000 / 60000)).padStart(2, "0");
      lbl.textContent = "tim kvar · nikotinfritt går bra";
      return;
    }
    stEl.textContent = "Ingen timer igång"; txt.textContent = "--:--"; lbl.textContent = "Tryck + när du tar en prilla";
    ring.style.strokeDashoffset = RING; ring.style.stroke = "var(--accent)";
    return;
  }
  cancel.disabled = false;
  const total = t.end - t.start, left = Math.max(0, t.end - now);
  ring.style.strokeDashoffset = RING * (1 - (total > 0 ? left / total : 0));
  txt.textContent = String(Math.floor(left / 60000)).padStart(2, "0") + ":" + String(Math.floor(left % 60000 / 1000)).padStart(2, "0");
  if (t.mode === "in") {
    spit.disabled = false;
    ring.style.stroke = left > 0 ? "var(--warn)" : "var(--danger)";
    if (left > 0) { stEl.textContent = "🟠 Nikotinprilla inne – max " + (t.min || S().inMin) + " min"; lbl.textContent = "Spotta ut senast " + hm(t.end) + (t.capped ? " – kvällszon" : ""); spit.classList.remove("pulse"); }
    else { stEl.textContent = "🔴 Dags att spotta ut prillan!"; lbl.textContent = t.capped ? "Kvällszonen har börjat" : (t.min || S().inMin) + " min har gått"; spit.classList.add("pulse"); }
  } else {
    spit.disabled = true; spit.classList.remove("pulse");
    if (t.eod) { ring.style.stroke = "var(--evening)"; stEl.textContent = "🌙 Inga fler nikotinprillor idag"; lbl.textContent = left > 0 ? "Kvällszon från " + hm(t.end) : "Kvällszon – bara nikotinfritt"; }
    else if (left > 0) { ring.style.stroke = "var(--afternoon)"; stEl.textContent = "🔵 Paus från nikotin"; lbl.textContent = "Nästa nikotinprilla tidigast " + hm(t.end); }
    else { ring.style.stroke = "var(--ok)"; stEl.textContent = "🟢 Nikotinprilla ok nu"; lbl.textContent = "Känn efter om du verkligen behöver en"; }
  }
}
