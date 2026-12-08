// Vy: Idag
import { S, st, save, getDayOf, eventsOn, getEvent } from "../store.js";
import { dk, h, hm, fmtNum, fmtDur, esc, addDk, mod, hmToMin } from "../util.js";
import { prodRange, inStock, zoneAt, zoneRange, ZONE_META, timer, startPause, stopTimer, snusDay, dueItems, mealStopTs, coffeeStopTs, bedTs, med, snusDay as sd } from "../logic.js";
import * as A from "../actions.js";
import { confirmBox, toast, playSound, setWakeLock, wakeLockSupported, ensureAudio } from "../ui.js";

const RING = 2 * Math.PI * 92;

export function renderToday(root) {
  const k = dk(), now = new Date(), z = zoneAt(now);
  root.innerHTML = "";

  /* --- Att göra (påminnelser) --- */
  const due = dueItems(now);
  const fu = st().followup;
  if (due.length || (fu && Date.now() >= fu.due)) {
    const card = h("div", { class: "card todo" }, h("h2", null, "Att göra nu"));
    if (fu && Date.now() >= fu.due) {
      const s = getEvent(fu.symId);
      if (s && !s.end) card.append(h("div", { class: "todoitem" },
        h("div", { class: "ti" }, "❓"),
        h("div", { class: "tt" }, h("b", null, "Har smärtan släppt?"), h("div", { class: "small" }, "Du tog " + fu.med + " för ca " + Math.round((Date.now() - fu.due) / 60000 + 20) + " min sedan")),
        h("div", { class: "tb" },
          h("button", { class: "mini ok", onclick: () => A.resolveSymptom(s.id) }, "Ja"),
          h("button", { class: "mini", onclick: () => { st().followup.due = Date.now() + 10 * 60000; save(); rerender(); } }, "Inte än"))));
      else { st().followup = null; save(); }
    }
    due.forEach(it => {
      const act = {
        med: () => A.logMed(it.id),
        bp: () => A.bp(),
        sleep: () => A.sleepDiary(it.key.split(":")[1]),
        eve: () => A.evening(it.key.split(":")[1])
      }[it.kind];
      card.append(h("div", { class: "todoitem" },
        h("div", { class: "ti" }, it.icon),
        h("div", { class: "tt" }, h("b", null, it.title), h("div", { class: "small" }, it.body)),
        h("div", { class: "tb" },
          h("button", { class: "mini ok", onclick: act }, it.kind === "med" ? "Tagit" : "Gör"),
          h("button", { class: "mini", title: "Hoppa över idag", onclick: () => { getDayOf(k).dismissed[it.key] = true; save(); rerender(); } }, "✕"))));
    });
    root.append(card);
  }

  /* --- Pågående episoder --- */
  const open = A.openSymptoms(), oh = A.openHives();
  if (open.length || oh.length) {
    const card = h("div", { class: "card active" }, h("h2", null, "Pågår"));
    open.forEach(s => card.append(h("div", { class: "todoitem" },
      h("div", { class: "ti" }, "😣"),
      h("div", { class: "tt" }, h("b", null, (s.kinds || [s.kind]).map(A.symLabel).join(", ")), h("div", { class: "small" }, "Sedan " + hm(s.ts) + " · styrka " + s.sev + "/5 · " + fmtDur((Date.now() - s.ts) / 60000))),
      h("div", { class: "tb col" },
        h("button", { class: "mini", onclick: () => A.logMed("novalucol") }, "Novalucol"),
        h("button", { class: "mini", onclick: () => A.logMed("galieve") }, "Galieve"),
        h("button", { class: "mini ok", onclick: () => A.resolveSymptom(s.id) }, "Har släppt")))));
    oh.forEach(s => card.append(h("div", { class: "todoitem" },
      h("div", { class: "ti" }, "🔴"),
      h("div", { class: "tt" }, h("b", null, "Utslag" + (s.areas?.length ? ": " + s.areas.join(", ") : "")), h("div", { class: "small" }, "Sedan " + hm(s.ts) + " · " + s.sev + "/5 · " + fmtDur((Date.now() - s.ts) / 60000))),
      h("div", { class: "tb" }, h("button", { class: "mini ok", onclick: () => A.endHives(s.id) }, "Borta")))));
    root.append(card);
  }

  /* --- Tidslinje för dagen: kaffestopp / matstopp / läggdags --- */
  const cs = coffeeStopTs(now), ms = mealStopTs(now), bt = bedTs(now);
  const chip = (icon, label, ts) => {
    const left = ts - Date.now();
    return h("div", { class: "cd" + (left <= 0 ? " passed" : left < 3600000 ? " soon" : "") },
      h("div", { class: "cdi" }, icon), h("div", null, h("div", { class: "cdl" }, label + " " + hm(ts)), h("div", { class: "cdv" }, left <= 0 ? "passerat" : "om " + fmtDur(left / 60000))));
  };
  root.append(h("div", { class: "cds" }, chip("☕", "Kaffestopp", cs), chip("🍽️", "Matstopp", ms), chip("🛏️", "Läggdags", bt)));

  /* --- Timer --- */
  const tc = h("div", { class: "card timer", id: "timerCard" },
    h("div", { class: "timerstate", id: "timerState" }),
    h("div", { class: "ringwrap", html: `<svg width="200" height="200" viewBox="0 0 210 210"><circle cx="105" cy="105" r="92" fill="none" stroke="#262b35" stroke-width="14"/><circle id="ring" cx="105" cy="105" r="92" fill="none" stroke="var(--accent)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/></svg><div class="ringtext"><div class="t" id="timerText">--:--</div><div class="l" id="timerLabel"></div></div>` }),
    h("button", { class: "bigbtn spit", id: "spitBtn", onclick: () => { ensureAudio(); startPause(); playSound("click"); toast("Paus startad – " + S().pauseMin + " min"); rerender(); } }, "Spottat ut prilla – Starta " + S().pauseMin + " min paus"),
    h("div", { class: "rowbtns" },
      h("button", { id: "cancelBtn", onclick: async () => { if (await confirmBox("Avbryta timern?", "<p>Loggade prillor påverkas inte.</p>", "Ja, avbryt", "Nej", true)) { stopTimer(); rerender(); } } }, "Avbryt timer"),
      wakeLockSupported() ? h("button", { id: "wlBtn", class: S().wakeLock ? "on" : "", onclick: () => { S().wakeLock = !S().wakeLock; save(); setWakeLock(S().wakeLock && !!timer()); rerender(); } }, (S().wakeLock ? "☀️ Skärm tänd: PÅ" : "☀️ Håll skärm tänd")) : null));
  root.append(tc);

  /* --- Snus --- */
  const sn = snusDay(k);
  const pc = h("div", { class: "card" }, h("h2", null, "Logga prilla"));
  S().products.forEach(p => {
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

  /* --- Snabblogg --- */
  const q = (icon, label, fn, cls) => h("button", { class: "qbtn " + (cls || ""), onclick: fn }, h("span", { class: "qi" }, icon), h("span", null, label));
  root.append(h("div", { class: "card" }, h("h2", null, "Snabblogg"),
    h("div", { class: "qgrid" },
      q("😣", "Fick ont", A.symptom, "red"),
      q("💊", "Medicin", A.medPicker),
      q("🍽️", "Mat & dryck", () => A.food()),
      q("☕", "Kaffe", () => A.quickDrink("Kaffe")),
      q("🥤", "Kolsyrat", () => A.quickDrink("Kolsyrat")),
      q("💧", "Vatten", () => A.quickDrink("Vatten")),
      q("🩺", "Blodtryck", A.bp),
      q("🔴", "Utslag", A.hives, "red"),
      q("😴", "Sömndagbok", () => A.sleepDiary()),
      q("🌙", "Kvällskoll", () => A.evening()),
      q("📝", "Anteckning", A.note),
      q("📖", "Dagbok", () => location.hash = "#dagbok"))));

  /* --- Dagens siffror --- */
  const saved = Math.max(0, S().oldLevelMg - sn.mg), pct = Math.round(saved / S().oldLevelMg * 100);
  const medsToday = eventsOn(k, "med");
  root.append(h("div", { class: "card" }, h("h2", null, "Idag"),
    h("div", { class: "stats" },
      h("div", { class: "stat" }, h("div", { class: "v" }, String(sn.count)), h("div", { class: "k" }, "prillor")),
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

  /* --- Varningssignaler --- */
  root.append(h("details", { class: "card warncard" },
    h("summary", null, "⚠️ När ska jag söka vård?"),
    h("div", { html: `
      <p><b>Ring 112</b> vid bröstsmärta med andnöd, kallsvett, illamående eller smärta som strålar ut i arm, käke eller rygg. Även vid svullnad i tunga/svalg eller andningsbesvär (allergisk reaktion).</p>
      <p><b>Kontakta vårdcentralen / 1177</b> om du får svårt att svälja mat (det fastnar), går ner i vikt utan att försöka, kräks blod eller kaffesumpsliknande, får svart avföring, om besvären inte blir bättre trots behandlingen – eller om blodtrycket ligger på 180/110 eller högre.</p>
      <p class="d"><b>Allergi:</b> ${S().allergies ? S().allergies.replace(/[<>&]/g, "") : "–"}. Ta aldrig Ipren, Treo, Magnecyl, Naproxen, Voltaren eller annan NSAID. Paracetamol (Alvedon) är alternativet – kontrollera att det inte är brustabletter med citronsyra.</p>` })));

  updateTimer();
}

let rerender = () => { };
export function setTodayRerender(fn) { rerender = fn; }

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
  if (!t) {
    stEl.textContent = "Ingen timer igång"; txt.textContent = "--:--"; lbl.textContent = "Tryck + när du tar en prilla";
    ring.style.strokeDashoffset = RING; ring.style.stroke = "var(--accent)";
    spit.disabled = true; spit.classList.remove("pulse"); cancel.disabled = true; return;
  }
  cancel.disabled = false;
  const total = t.end - t.start, left = Math.max(0, t.end - now);
  ring.style.strokeDashoffset = RING * (1 - (total > 0 ? left / total : 0));
  txt.textContent = String(Math.floor(left / 60000)).padStart(2, "0") + ":" + String(Math.floor(left % 60000 / 1000)).padStart(2, "0");
  if (t.mode === "in") {
    spit.disabled = false;
    ring.style.stroke = left > 0 ? "var(--warn)" : "var(--danger)";
    if (left > 0) { stEl.textContent = "🟠 Prilla inne – max " + (t.min || S().inMin) + " min"; lbl.textContent = "Spotta ut senast " + hm(t.end); spit.classList.remove("pulse"); }
    else { stEl.textContent = "🔴 Dags att spotta ut prillan!"; lbl.textContent = (t.min || S().inMin) + " min har gått"; spit.classList.add("pulse"); }
  } else {
    spit.disabled = true; spit.classList.remove("pulse");
    if (left > 0) { ring.style.stroke = "var(--afternoon)"; stEl.textContent = "🔵 Paus mellan prillor"; lbl.textContent = "Nästa tidigast " + hm(t.end); }
    else { ring.style.stroke = "var(--ok)"; stEl.textContent = "🟢 Pausen är slut"; lbl.textContent = "Känn efter om du verkligen behöver en"; }
  }
}
