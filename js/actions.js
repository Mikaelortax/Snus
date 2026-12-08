// Användarflöden: loggning med formulär och varningar
import { S, st, save, addEvent, updEvent, getEvent, getDayOf, eventsOn, lastEvent } from "./store.js";
import { dk, hm, fmtNum, esc, h, hmToMin, fmtDate, addDk } from "./util.js";
import { modal, formModal, confirmBox, toast, playSound, vibrate, ensureAudio, closeModal } from "./ui.js";
import { sleepText, zoneAt, product, zoneProduct, prodRange, productAllowedNow, inStock, timer, startIn, startPause, pauseLeftMs, snusDay, med, bpLevel, mealStopTs, coffeeStopTs, sleepNightKey, sleepCalc } from "./logic.js";

let rerender = () => { };
export function setRerender(fn) { rerender = fn; }
const done = msg => { if (msg) toast(msg); rerender(); };

/* ================= UNDANTAG ================= */
export const EXC_REASONS = ["Jobb / ute", "Socialt / kalas", "Sjuk / mådde dåligt", "Resa", "Annat"];
/** Frågar om något som går emot planen var ett undantag. Returnerar orsak (sträng), "" (nej) eller null (avbryt). */
export async function askException(what) {
  const r = await modal("Var det ett undantag?",
    `<p>${what}</p><p class="small">Kunde du inte styra det (jobb, kalas, sjuk…)? Då markeras det som <b>undantag</b>. Det räknas fortfarande med när appen letar samband med dina symtom, men syns som undantag i statistik och rapport och bryter inte streaken.</p>`,
    [...EXC_REASONS.map(x => ({ text: "Ja – " + x, value: x, cls: "b-sec" })), { text: "Nej, inget undantag", value: "__no", cls: "b-primary" }]);
  if (r === undefined || r === false) return null;
  return r === "__no" ? "" : r;
}
const excFields = r => r ? { exc: true, excReason: r } : {};

/* ================= SNUS ================= */
export async function addSnus(pid) {
  ensureAudio();
  let p = product(pid); const now = new Date(), z = zoneAt(now); let nicExc = "";
  // Nikotinfritt: alltid ok, ingen timer. Koffeinprillor (Cafero) följer kaffestoppet.
  if (p.mg === 0) {
    if (p.caffeine && Date.now() >= coffeeStopTs(now)) {
      playSound("warn"); vibrate([250, 100, 250]);
      const nf = S().products.find(q => q.mg === 0 && !q.caffeine);
      const r = await modal("☕ Kaffestopp passerat", `<p class="w">${esc(p.name)} innehåller ca <b>${p.caffeine} mg koffein</b> – lika mycket som en kopp kaffe. Efter kaffestoppet (${S().coffeeStop}) stör koffeinet insomningen, och det kan också ge mer reflux.</p>`,
        [...(nf ? [{ text: "🟢 Ta " + nf.name + " istället", value: nf.id, cls: "b-primary" }] : []), { text: "Avbryt", value: false }, { text: "Logga ändå", value: pid, cls: "b-danger" }]);
      if (!r) return;
      if (r !== pid) return addSnus(r);
      var cafExc = await askException(p.name + " efter kaffestoppet.");
      if (cafExc === null) return;
    }
    addEvent({ t: "snus", p: pid, mg: 0, caffeine: p.caffeine || 0, ...excFields(typeof cafExc === "string" ? cafExc : "") });
    if (p.caffeine) { playSound("click"); return done("☕ " + p.name + " loggad (" + p.caffeine + " mg koffein)"); }
    playSound("click"); vibrate(40);
    return done("🟢 Nikotinfri loggad – nikotintimern påverkas inte");
  }
  // Samma sort finns för flera zoner (t.ex. General White förmiddag/eftermiddag) → räkna på rätt zon
  if (!p.temp && p.zone !== z && z !== "evening") {
    const twin = S().products.find(q => q.zone === z && !q.temp && q.name === p.name && q.mg === p.mg);
    if (twin) { pid = twin.id; p = twin; }
  }
  const w = []; let level = "warn"; const alt = [];
  const pl = pauseLeftMs();
  if (pl > 0 && p.mg > 0) {
    w.push(`<p class="w">⏳ <b>Nästa nikotinprilla tidigast ${hm(timer().end)}</b> – ${Math.ceil(pl / 60000)} min kvar.<br>Ta en nikotinfri så länge, den är alltid ok.</p>`);
    const nf = S().products.find(q => q.mg === 0);
    if (nf) alt.push({ text: "🟢 Ta en nikotinfri istället", value: nf.id, cls: "b-primary" });
  }
  const t = timer();
  if (t && t.mode === "in" && t.end > Date.now() && p.mg > 0) w.push(`<p class="w">👄 Du har redan en prilla inne (sedan ${hm(t.start)}). Spotta ut den först.</p>`);
  if (!inStock(p)) {
    await modal("Lagret är slut", `<p>${esc(p.name)} är slut. Byt till <b>${esc(zoneProduct(z)?.name || "nästa sort")}</b>.</p>`);
    return;
  }
  // Tillfälligt lager med eget tidsfönster (Knox Xtra Stark: bara 06–12)
  if (p.until && p.mg > 0 && z !== "evening" && !productAllowedNow(p, now)) {
    level = "danger";
    const ap = z === "afternoon" ? zoneProduct("afternoon") : zoneProduct("morning");
    w.push(`<p class="d">🚫 <b>${esc(p.name)} (${fmtNum(p.mg)} mg) får bara tas ${prodRange(p)}.</b> Den är stark och fuktig och rinner lätt ner mot matstrupen.<br><br>Nu gäller <b>${esc(ap ? ap.name : "en mildare sort")}${ap ? " (" + fmtNum(ap.mg) + " mg)" : ""}</b>.</p>`);
    if (ap && ap.id !== p.id) alt.push({ text: "Ta " + ap.name + " istället", value: ap.id, cls: "b-primary" });
  }
  if (p.mg > 0 && z === "afternoon" && p.zone === "morning" && !p.until) {
    const ap = zoneProduct("afternoon");
    w.push(`<p class="w">🔵 Det är eftermiddag – nu gäller <b>${esc(ap ? ap.name : "eftermiddagssorten")}</b>, inte ${esc(p.name)}.</p>`);
    if (ap) alt.push({ text: "Logga " + ap.name + " istället", value: ap.id, cls: "b-sec" });
  }
  if (p.mg > 0 && z === "evening") {
    level = "danger";
    const zp = zoneProduct("evening");
    w.push(`<p class="d">🚫 <b>Kvällszon – nikotin stör nu sömnen</b> och slappnar av övre magmunnen, vilket förvärrar refluxen i natt. Ta hellre <b>${esc(zp ? zp.name : "nikotinfritt")}</b>.<br><br>Loggar du den här bryts kvälls-streaken.</p>`);
    if (zp) alt.unshift({ text: "🟢 Ta " + zp.name + " istället", value: zp.id, cls: "b-primary" });
  }
  const cnt = snusDay(dk()).byP[pid] || 0;
  if (p.max && cnt >= p.max) w.push(`<p class="w">📊 Du har redan tagit ${cnt} st ${esc(p.name)} idag – det är ditt maxmål (${p.max}).</p>`);

  if (w.length) {
    playSound(level); vibrate(level === "danger" ? [400, 100, 400, 100, 400] : [250, 100, 250]);
    const btns = level === "danger"
      ? [...alt, { text: "Avbryt", value: false }, { text: "Logga ändå (" + p.name + ")", value: pid, cls: "b-danger" }]
      : [...alt, { text: "Avbryt – jag väntar", value: false, cls: alt.length ? "b-sec" : "b-primary" }, { text: "Logga ändå (" + p.name + ")", value: pid, cls: "b-danger" }];
    const r = await modal(level === "danger" ? "⚠️ Stopp – kvällszon" : "⚠️ Vänta lite", w.join(""), btns);
    if (!r) return;
    pid = r;
    if (product(pid).mg === 0) return addSnus(pid);
    if (pid === p.id) {
      nicExc = await askException(level === "danger" ? "Nikotin i kvällszonen." : "Nikotinprilla trots varningen.");
      if (nicExc === null) return;
    }
  }
  const pp = product(pid);
  addEvent({ t: "snus", p: pid, mg: pp.mg, ...excFields(nicExc) });
  const min = pp.inMin || S().inMin;
  startIn(min);
  playSound("click"); vibrate(60);
  if (pp.stockLeft === 0) {
    const nx = S().products.find(q => q.zone === pp.zone && !q.temp);
    await modal("🎉 Lagret är slut!", `<p>Sista prillan ${esc(pp.name)} är tagen. Från och med nu gäller <b>${esc(nx ? nx.name : "nästa sort")}</b> på ${pp.zone === "morning" ? "förmiddagarna" : "den här tiden"}.</p>`);
  }
  done("+1 " + pp.name + " · spotta ut om " + min + " min" + (pp.stockLeft != null ? " · " + pp.stockLeft + " kvar i lagret" : ""));
}

/* ================= SUG ================= */
export async function craving() {
  ensureAudio();
  const ev = addEvent({ t: "craving", ok: null });
  const box = h("div", { class: "breath" },
    h("div", { class: "bcircle", id: "bcircle" }),
    h("div", { class: "btext", id: "btext" }, "Andas in…"),
    h("div", { class: "small center", id: "bleft" }, "2:00"),
    h("p", { class: "small center" }, "Suget brukar toppa och gå över på några minuter. Drick ett glas vatten, res dig och gå en sväng."));
  let sec = 120, phase = 0;
  const steps = ["Andas in… 4", "Håll… 4", "Andas ut… 6", "Vila… 2"], lens = [4, 4, 6, 2];
  let pt = 0;
  const iv = setInterval(() => {
    sec--; pt++;
    if (pt >= lens[phase]) { pt = 0; phase = (phase + 1) % 4; }
    const c = document.getElementById("bcircle"), tx = document.getElementById("btext"), l = document.getElementById("bleft");
    if (!c) return;
    c.className = "bcircle p" + phase; tx.textContent = steps[phase];
    l.textContent = Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
    if (sec <= 0) { clearInterval(iv); playSound("done"); tx.textContent = "Klart! 💪"; }
  }, 1000);
  setTimeout(() => { const c = document.getElementById("bcircle"); if (c) c.className = "bcircle p0"; }, 50);
  const r = await modal("🫁 Sug – andas 2 minuter", box, [
    { text: "✅ Jag klarade mig utan prilla", value: "ok", cls: "b-primary" },
    { text: "Jag tog en prilla ändå", value: "no", cls: "b-sec" }]);
  clearInterval(iv);
  updEvent(ev.id, { ok: r === "ok" ? true : r === "no" ? false : null });
  done(r === "ok" ? "Snyggt! Suget loggat som klarat 💪" : "Suget loggat");
}

/* ================= SYMTOM ================= */
export const SYM_KINDS = [
  { v: "chest", l: "Bröstsmärta / halsbränna" }, { v: "swallow", l: "Smärta vid sväljning" },
  { v: "regurg", l: "Sura uppstötningar" }, { v: "stomach", l: "Magont / illamående" },
  { v: "cough", l: "Hosta / heshet" }, { v: "back", l: "Ryggen / bröstryggen" }, { v: "other", l: "Annat" }];
export const symLabel = v => (SYM_KINDS.find(s => s.v === v) || { l: v }).l;

export async function symptom() {
  const v = await formModal("😣 Fick ont / symtom", [
    { k: "kinds", label: "Vad känns?", type: "chips", multi: true, options: SYM_KINDS, value: [] },
    { k: "sev", label: "Hur ont?", type: "scale", min: 1, max: 5, ends: ["lite", "väldigt"] },
    { k: "ts", label: "När började det?", type: "datetime" },
    { k: "note", label: "Anteckning", type: "text", placeholder: "t.ex. efter middag, låg ner…" },
    { type: "info", cls: "dangerinfo", html: "Bröstsmärta med andnöd, kallsvett, illamående eller smärta som strålar ut i arm/käke → <b>ring 112</b>." }
  ], { validate: x => !x.kinds.length ? "Välj minst ett symtom" : x.sev == null ? "Välj hur ont (1–5)" : null });
  if (!v) return;
  addEvent({ t: "sym", ts: v.ts, kind: v.kinds[0], kinds: v.kinds, sev: v.sev, note: v.note, end: null });
  done("Symtom loggat – tryck \"Har släppt\" när det går över");
}
/** Frågar när besväret släppte: nu, för X min sedan eller valfri tid */
async function askWhen(title, startTs) {
  const ago = m => Date.now() - m * 60000;
  const opts = [0, 15, 30, 60].filter(m => ago(m) > startTs);
  const r = await modal(title, "<p>Välj när det släppte. Har du redan ändrat dig kan du välja tid själv.</p>",
    [...opts.map(m => ({ text: m ? "För " + m + " min sedan (" + hm(ago(m)) + ")" : "Nu (" + hm(Date.now()) + ")", value: ago(m), cls: m ? "b-sec" : "b-primary" })),
    { text: "🕑 Välj tid…", value: "pick", cls: "b-sec" }, { text: "Avbryt", value: false }]);
  if (r !== "pick") return r || null;
  const v = await formModal(title, [{ k: "end", label: "Släppte", type: "datetime", value: Date.now() }],
    { validate: x => x.end <= startTs ? "Måste vara efter att det började (" + hm(startTs) + ")" : x.end > Date.now() + 60000 ? "Kan inte vara i framtiden" : null });
  return v ? v.end : null;
}
export async function resolveSymptom(id, ts) {
  const e0 = getEvent(id); if (!e0) return;
  if (ts == null) { ts = await askWhen("😌 När släppte smärtan?", e0.ts); if (!ts) return; }
  updEvent(id, { end: ts });
  if (st().followup && st().followup.symId === id) { st().followup = null; save(); }
  const e = getEvent(id);
  done("Loggat: släppte efter " + Math.round((ts - e.ts) / 60000) + " min");
}
export const openSymptoms = () => eventsOn(dk(), "sym").concat(eventsOn(dk(Date.now() - 86400000), "sym")).filter(s => !s.end && Date.now() - s.ts < 12 * 3600000);

/* ================= MEDICIN ================= */
const NSAID = /ipren|ibuprofen|ibumetin|treo|naproxen|pronaxen|naprosyn|diklofenak|voltaren|eeze|acetylsalicyl|asa\b|aspirin|magnecyl|bamyl|albyl|alindrin|orudis|ketoprofen|celecoxib|etorikoxib|arcoxia|nsaid/i;
const CITRIC = /brus|citron|citric|e ?330/i;
export async function logMed(id, opts = {}) {
  const m = med(id);
  addEvent({ t: "med", med: id, name: m ? m.name : id, dose: m?.dose || "", ts: opts.ts || Date.now() });
  // Uppföljning: om ett symtom pågår och det är en vid behov-medicin
  const open = openSymptoms();
  if (m && m.kind === "prn" && open.length) {
    st().followup = { symId: open[open.length - 1].id, due: Date.now() + 20 * 60000, med: m.name }; save();
    done(m.name + " loggad · jag frågar om 20 min om det släppt");
  } else done((m ? m.name : id) + " loggad ✅");
}
export async function medPicker() {
  const k = dk();
  const list = h("div", { class: "medlist" });
  const p = new Promise(res => {
    S().meds.filter(m => m.active).forEach(m => {
      const taken = eventsOn(k, "med").filter(e => e.med === m.id);
      list.append(h("button", { class: "medbtn", onclick: () => res(m.id) },
        h("div", null, h("b", null, m.name + (m.dose ? " " + m.dose : "")), h("div", { class: "small" }, (m.kind === "prn" ? "Vid behov" : "Schemalagd " + (m.times || []).join(", ")) + (m.note ? " · " + m.note : ""))),
        h("span", { class: "pill" + (taken.length ? " ok" : "") }, taken.length ? "✓ " + taken.map(t => hm(t.ts)).join(", ") : "Ta")));
    });
    list.append(h("button", { class: "medbtn", onclick: () => res("__other") }, h("b", null, "➕ Annan medicin…")));
    modal("💊 Medicin", list, [{ text: "Stäng", value: false }]).then(v => res(v));
  });
  const r = await p;
  if (!r) return;
  if (document.getElementById("modal").classList.contains("show")) closeModal(undefined);
  if (r === "__other") return otherMed();
  logMed(r);
}
async function otherMed() {
  const v = await formModal("💊 Annan medicin", [
    { type: "info", cls: "dangerinfo", html: "Allergi: " + esc(S().allergies || "") + ". Kolla alltid innehållet – fråga apoteket vid osäkerhet." },
    { k: "name", label: "Namn", type: "text", placeholder: "t.ex. Alvedon 500 mg" },
    { k: "dose", label: "Dos", type: "text", placeholder: "t.ex. 2 tabletter" },
    { k: "ts", label: "Tid", type: "datetime" }
  ], { validate: x => !x.name ? "Skriv namnet" : null });
  if (!v) return;
  if (NSAID.test(v.name)) {
    playSound("danger"); vibrate([400, 100, 400]);
    const ok = await confirmBox("🚫 Allergi – NSAID", "<p class='d'><b>Du är allergisk mot acetylsalicylsyra.</b> Ipren, Treo, Magnecyl, Naproxen, Voltaren och andra NSAID kan ge samma reaktion – t.ex. utslag, svullnad eller andningsbesvär – och förvärrar dessutom magkatarr och reflux.<br><br>Har du redan tagit det och får svullnad i ansikte/tunga/svalg eller svårt att andas: <b>ring 112</b>. Vid andra besvär: ring 1177.</p>", "Logga ändå (redan tagen)", "Avbryt", true);
    if (!ok) return;
  } else if (CITRIC.test(v.name + " " + (v.dose || ""))) {
    playSound("warn");
    const ok = await confirmBox("⚠️ Citronsyra?", "<p class='w'>Brustabletter och vissa smaksatta läkemedel innehåller ofta <b>citronsyra</b> (E330), som du är allergisk mot. Kontrollera innehållsförteckningen eller fråga på apoteket.</p>", "Logga ändå", "Avbryt", true);
    if (!ok) return;
  }
  addEvent({ t: "med", med: "other", name: v.name, dose: v.dose, ts: v.ts });
  done(v.name + " loggad");
}

/* ================= MAT & DRYCK ================= */
export const FOOD_ITEMS = ["Kaffe", "Te", "Kolsyrat", "Alkohol", "Energidryck", "Juice/citrus", "Vatten", "Mjölk",
  "Fet/stekt", "Stark/kryddig", "Tomat", "Choklad", "Lök/vitlök", "Mejeri", "Skaldjur/fisk", "Nötter", "Ägg", "Bär/frukt"];
export const FOOD_CATS = [{ v: "meal", l: "Måltid" }, { v: "snack", l: "Mellanmål" }, { v: "drink", l: "Dryck" }];
export async function food(preset = {}) {
  const v = await formModal("🍽️ Mat & dryck", [
    { k: "cat", label: "Typ", type: "chips", options: FOOD_CATS, value: preset.cat || "meal" },
    { k: "what", label: "Vad?", type: "text", placeholder: "t.ex. pasta med köttfärssås", value: "" },
    { k: "items", label: "Innehöll", type: "chips", multi: true, options: FOOD_ITEMS, value: preset.items || [] },
    { k: "size", label: "Portion", type: "chips", options: ["Liten", "Normal", "Stor"], value: "Normal" },
    { k: "ts", label: "Tid", type: "datetime" }
  ]);
  if (!v) return;
  saveFood(v);
}
async function saveFood(v) {
  const now = new Date(v.ts), plan = [], warn = [];
  if (v.ts >= mealStopTs(now) && v.cat !== "drink") plan.push("Mat efter matstoppet");
  if ((v.items || []).includes("Kaffe") && v.ts >= coffeeStopTs(now)) plan.push("Kaffe efter kaffestoppet");
  else if (v.ts >= mealStopTs(now) && (v.items || []).some(i => ["Kolsyrat", "Alkohol", "Kaffe", "Juice/citrus"].includes(i))) plan.push("Refluxdryck nära läggdags");
  if ((v.items || []).some(i => ["Juice/citrus", "Kolsyrat", "Energidryck"].includes(i))) warn.push("kan innehålla citronsyra (E330)");
  let exc = "";
  if (plan.length) {
    playSound("warn"); vibrate([150, 80, 150]);
    exc = await askException(plan.join(" och ") + ".");
    if (exc === null) return;
  }
  addEvent({ t: "food", ts: v.ts, cat: v.cat, what: v.what || "", items: v.items || [], size: v.size || null, ...excFields(exc) });
  const notes = [...(exc ? ["undantag: " + exc.toLowerCase()] : plan.map(x => x.toLowerCase())), ...warn];
  done(notes.length ? "Loggat – " + notes.join(", ") : "Mat/dryck loggad");
}
export function quickDrink(item) {
  saveFood({ cat: "drink", what: "", items: [item], size: "Normal", ts: Date.now() });
}

/* ================= BLODTRYCK ================= */
export async function bp() {
  const last = lastEvent("bp");
  const v = await formModal("🩺 Blodtryck", [
    { type: "info", html: "<b>Så mäter du:</b> sitt still 5 min, fötterna i golvet, armen i hjärthöjd. Ingen prilla, kaffe eller rökning 30 min innan. Mät 2 gånger med 1 min mellanrum." },
    { type: "info", html: "<b>Mätning 1</b>" },
    { k: "sys", label: "Övre (systoliskt)", type: "number", unit: "mmHg", placeholder: last ? String(last.sys) : "120" },
    { k: "dia", label: "Nedre (diastoliskt)", type: "number", unit: "mmHg", placeholder: last ? String(last.dia) : "80" },
    { k: "pulse", label: "Puls", type: "number", unit: "slag/min", placeholder: "70" },
    { type: "info", html: "<b>Mätning 2</b> (efter 1 min – valfritt)" },
    { k: "sys2", label: "Övre", type: "number", unit: "mmHg" },
    { k: "dia2", label: "Nedre", type: "number", unit: "mmHg" },
    { k: "pulse2", label: "Puls", type: "number", unit: "slag/min" },
    { k: "arm", label: "Arm", type: "chips", options: ["Vänster", "Höger"], value: last?.arm || "Vänster" },
    { k: "ts", label: "Tid", type: "datetime" },
    { k: "note", label: "Anteckning", type: "text", placeholder: "t.ex. stressad, efter kaffe, efter prilla" }
  ], { validate: x => !x.sys || !x.dia ? "Fyll i övre och nedre värdet för mätning 1" : (x.sys2 && !x.dia2) || (!x.sys2 && x.dia2) ? "Fyll i både övre och nedre för mätning 2" : x.sys < 50 || x.sys > 260 || x.dia < 30 || x.dia > 160 ? "Kontrollera värdena" : null });
  if (!v) return;
  const sess = Date.now().toString(36);
  addEvent({ t: "bp", ts: v.ts, sys: v.sys, dia: v.dia, pulse: v.pulse, arm: v.arm, note: v.note, sess });
  if (v.sys2 && v.dia2) addEvent({ t: "bp", ts: v.ts + 60000, sys: v.sys2, dia: v.dia2, pulse: v.pulse2, arm: v.arm, note: "mätning 2", sess });
  const msys = v.sys2 && v.dia2 ? Math.round((v.sys + v.sys2) / 2) : v.sys, mdia = v.sys2 && v.dia2 ? Math.round((v.dia + v.dia2) / 2) : v.dia;
  v.sys = msys; v.dia = mdia;
  const lv = bpLevel(Math.max(msys, v.sys2 || 0) >= 180 ? 180 : msys, mdia);
  if (lv === "danger") {
    playSound("danger");
    await modal("⚠️ Mycket högt värde", `<p class="d"><b>${v.sys}/${v.dia}</b> är mycket högt. Vila 5 minuter och mät igen.<br><br>Om det fortfarande är så högt: <b>ring 1177</b> för råd idag. Har du bröstsmärta, andnöd, svår huvudvärk, synpåverkan, svaghet eller talsvårigheter: <b>ring 112</b>.</p>`);
    done();
  } else if (lv === "high") done(`Loggat ${v.sys}/${v.dia} – över hemmagränsen 135/85`);
  else done(`Blodtryck ${v.sys}/${v.dia}${v.sys2 ? " (snitt)" : ""} loggat ✅`);
}

/* ================= UTSLAG (urtikaria) ================= */
export const HIVE_AREAS = ["Ansikte", "Hals", "Armar", "Händer", "Bröst/mage", "Rygg", "Ben", "Fötter", "Hela kroppen"];
export async function hives() {
  const v = await formModal("🔴 Utslag / nässelutslag", [
    { k: "ts", label: "När kom de?", type: "datetime" },
    { k: "sev", label: "Hur mycket utslag?", type: "scale", min: 1, max: 5, ends: ["några få", "väldigt mycket"] },
    { k: "itch", label: "Klåda", type: "scale", min: 0, max: 5, ends: ["ingen", "outhärdlig"] },
    { k: "areas", label: "Var?", type: "chips", multi: true, options: HIVE_AREAS, value: [] },
    { k: "swell", label: "Svullnad?", type: "chips", multi: true, options: ["Läppar", "Ögonlock", "Händer/fötter", "Tunga/svalg", "Andningsbesvär"], value: [] },
    { k: "trigger", label: "Möjlig utlösare", type: "chips", multi: true, options: ["Mat", "Citronsyra?", "Medicin/ASA?", "Värme/dusch", "Kyla", "Tryck/kläder", "Stress", "Träning", "Infektion", "Vet ej"], value: [] },
    { k: "note", label: "Anteckning", type: "text", placeholder: "t.ex. åt räkor, ny tvål… (ta gärna en bild med kameran)" }
  ], { validate: x => x.sev == null ? "Välj hur mycket utslag (1–5)" : null });
  if (!v) return;
  addEvent({ t: "hives", ts: v.ts, sev: v.sev, itch: v.itch, areas: v.areas, swell: v.swell, trigger: v.trigger, note: v.note, end: null });
  if (v.swell.includes("Tunga/svalg") || v.swell.includes("Andningsbesvär")) {
    playSound("danger"); vibrate([500, 100, 500]);
    await modal("🚨 Ring 112", `<p class="d"><b>Svullnad i tunga/svalg eller andningsbesvär kan vara en allvarlig allergisk reaktion.</b><br><br>Ring 112 direkt.</p>`, [{ text: "Ring 112", value: true, cls: "b-danger" }, { text: "Stäng", value: false }]).then(c => { if (c) location.href = "tel:112"; });
  }
  done("Utslag loggade – tryck \"Borta\" när de försvunnit");
}
export async function endHives(id) {
  const e0 = getEvent(id); if (!e0) return;
  const ts = await askWhen("✅ När försvann utslagen?", e0.ts); if (!ts) return;
  updEvent(id, { end: ts });
  const e = getEvent(id);
  done("Utslagen varade " + Math.round((e.end - e.ts) / 60000) + " min");
}
export const openHives = () => eventsOn(dk(), "hives").concat(eventsOn(dk(Date.now() - 86400000), "hives")).filter(s => !s.end && Date.now() - s.ts < 36 * 3600000);

/* ================= SÖMNDAGBOK ================= */
export async function sleepDiary(nightK) {
  nightK = nightK || sleepNightKey();
  const day = getDayOf(nightK), s = day.sleep || {};
  const v = await formModal("😴 Natten " + fmtDate(nightK) + " → " + fmtDate(addDk(nightK, 1)), [
    { k: "bed", label: "Gick till sängs", type: "time", value: s.bed || S().bedTime },
    { k: "lightsOut", label: "Släckte / försökte sova", type: "time", value: s.lightsOut || s.bed || S().bedTime },
    { k: "latency", label: "Tid att somna", type: "duration", value: s.latency ?? "", presets: [15, 30, 60, 90, 120, 150, 180, 240] },
    { k: "wakings", label: "Antal uppvaknanden", type: "number", value: s.wakings ?? "", presets: [0, 1, 2, 3, 4, 5] },
    { k: "waso", label: "Vaken under natten", hint: "(efter att du somnat – räkna inte med insomningen)", type: "duration", value: s.waso ?? "", presets: [0, 15, 30, 60, 90, 120] },
    { k: "finalWake", label: "Vaknade slutligen", type: "time", value: s.finalWake || S().wakeTime },
    { k: "outOfBed", label: "Steg upp", type: "time", value: s.outOfBed || s.finalWake || S().wakeTime },
    { k: "quality", label: "Sömnkvalitet", type: "scale", min: 1, max: 5, value: s.quality, ends: ["mycket dålig", "mycket bra"] },
    { k: "rested", label: "Utvilad?", type: "scale", min: 1, max: 5, value: s.rested, ends: ["inte alls", "helt"] },
    { k: "nightReflux", label: "Reflux / sväljsmärta i natt", type: "scale", min: 0, max: 5, value: s.nightReflux, ends: ["inget", "svårt"] },
    { k: "wokeBy", label: "Väcktes av", type: "chips", multi: true, options: ["Reflux/sura uppstötningar", "Bröstsmärta", "Klåda/utslag", "Ryggont", "Toalett", "Oro/tankar", "Ljud", "Vet ej"], value: s.wokeBy || [] },
    { k: "side", label: "Sov på vänster sida?", type: "chips", options: ["Ja", "Delvis", "Nej", "Vet ej"], value: s.side || null },
    { k: "head", label: "Höjd huvudända", type: "toggle", value: s.head ?? true },
    { k: "screen", label: "Mobil/skärm sista timmen", type: "toggle", value: s.screen ?? false },
    { k: "nap", label: "Tupplur igår", type: "duration", value: s.nap ?? "", presets: [0, 15, 30, 60, 90] },
    { k: "note", label: "Anteckning", type: "textarea", value: s.note || "", placeholder: "Drömmar, tankar, vad som störde…" }
  ], {
    live: x => {
      const c = sleepCalc(x); if (!c) return "";
      return `<b>😴 ${sleepText(x)}</b>` + (c.merged ? `<div class="small">Insomning + vaken-tid blev längre än natten, så jag räknar som att vaken-tiden inkluderar insomningen.</div>` : "");
    }
  });
  if (!v) return;
  day.sleep = v; save();
  const c = sleepCalc(v);
  done(c ? "Sömn sparad · " + Math.floor(c.tst / 60) + " h " + (c.tst % 60) + " min sömn" : "Sömn sparad");
}

/* ================= KVÄLLSAVSTÄMNING ================= */
export async function evening(k) {
  if (!k) {
    // Kvällsavstämningen gäller den kväll/dag du nyss haft. På förmiddagen frågar vi vilken.
    const today = dk(), yest = dk(Date.now() - 86400000);
    if (new Date().getHours() < 12) {
      k = await modal("🌙 Vilken kväll gäller det?", `<p>Kvällsavstämningen beskriver <b>en dag och kvällen innan du somnade</b>. Fyller du i den på förmiddagen är det oftast gårdagen du menar.</p>`, [
        { text: "Igår kväll (" + fmtDate(yest) + ")", value: yest, cls: "b-primary" },
        { text: "Idag (" + fmtDate(today) + ")", value: today, cls: "b-sec" },
        { text: "Avbryt", value: false }]);
      if (!k) return;
    } else k = today;
  }
  const day = getDayOf(k), e = day.eve || {};
  const fields = [
    { k: "reflux", label: "Reflux / halsbränna ikväll", type: "scale", min: 0, max: 5, value: e.reflux, ends: ["inget", "svårt"] },
    { k: "swallow", label: "Ont att svälja saliv ikväll?", type: "chips", options: ["Nej", "Lite", "Ja"], value: e.swallow || null },
    { type: "info", html: "<b>Utslag senaste dygnet (UAS)</b> – används av vården för att följa nässelutslag." },
    { k: "uasW", label: "Hur många utslag (kvaddlar)?", type: "chips", options: [{ v: 0, l: "0 Inga" }, { v: 1, l: "1 Få (under 20)" }, { v: 2, l: "2 Måttligt (20–50)" }, { v: 3, l: "3 Många (över 50 / stora fält)" }], value: e.uasW ?? null },
    { k: "uasI", label: "Hur mycket klåda?", type: "chips", options: [{ v: 0, l: "0 Ingen" }, { v: 1, l: "1 Lätt" }, { v: 2, l: "2 Måttlig – besvärande" }, { v: 3, l: "3 Svår – stör sömn/vardag" }], value: e.uasI ?? null },
    { k: "back", label: "Ryggvärk idag", type: "scale", min: 0, max: 5, value: e.back, ends: ["ingen", "svår"] },
    { k: "stress", label: "Stress idag", type: "scale", min: 0, max: 5, value: e.stress, ends: ["lugn", "mycket"] },
    { k: "mood", label: "Dagsform", type: "scale", min: 1, max: 5, value: e.mood, ends: ["dålig", "bra"] },
    { k: "alarm", label: "Har något av detta hänt idag?", hint: "(viktigt för vården)", type: "chips", multi: true, options: ["Maten fastnar när jag sväljer", "Kräkts", "Blod i kräkning / kaffesump", "Svart avföring", "Gått ner i vikt utan att försöka"], value: e.alarm || [] },
    { k: "exercise", label: "Rörelse/träning idag", type: "chips", options: ["Ingen", "Promenad", "Träning"], value: e.exercise || null },
    ...S().checks.map(c => ({ k: "c_" + c.id, label: c.text, type: "toggle", value: !!day.checks[c.id] })),
    { k: "note", label: "Anteckning", type: "textarea", value: e.note || "" }
  ];
  const v = await formModal("🌙 Kvällsavstämning – " + fmtDate(k), fields);
  if (!v) return;
  const eve = {};
  for (const [kk, val] of Object.entries(v)) {
    if (kk.startsWith("c_")) day.checks[kk.slice(2)] = val; else eve[kk] = val;
  }
  day.eve = eve; save();
  if ((eve.alarm || []).length) {
    playSound("warn");
    const bleed = eve.alarm.some(a => /Blod|Svart/.test(a));
    await modal(bleed ? "🚨 Sök vård idag" : "⚠️ Kontakta vårdcentralen",
      `<p class="d">${eve.alarm.join(", ")} är varningssignaler som vården behöver veta om. ${bleed ? "<b>Blod i kräkning eller svart avföring: ring 1177 nu</b> – vid stor blödning, yrsel eller svimning ring 112." : "Kontakta vårdcentralen eller 1177 inom kort och berätta."}</p>`);
  }
  done("Kvällsavstämning sparad – sov gott 🌙");
}

/* ================= ANTECKNING ================= */
export async function note() {
  const v = await formModal("📝 Anteckning", [
    { k: "text", label: "Vad vill du notera?", type: "textarea", rows: 4, placeholder: "t.ex. pratade med VC, ny medicin, dålig dag…" },
    { k: "ts", label: "Tid", type: "datetime" }
  ], { validate: x => !x.text ? "Skriv något" : null });
  if (!v) return;
  addEvent({ t: "note", ts: v.ts, text: v.text });
  done("Anteckning sparad");
}


/* ================= ÄNDRA EN LOGGNING ================= */
export async function editEvent(e) {
  const endFields = () => [
    { k: "ended", label: e.t === "hives" ? "Utslagen har försvunnit" : "Det har släppt", type: "toggle", value: !!e.end },
    { k: "end", label: e.t === "hives" ? "Försvann" : "Släppte", hint: "(gäller om reglaget ovan är på)", type: "datetime", value: e.end || Date.now() }];
  let fields, title = "✏️ Ändra";
  switch (e.t) {
    case "sym": title += " symtom"; fields = [
      { k: "kinds", label: "Vad kändes?", type: "chips", multi: true, options: SYM_KINDS, value: e.kinds || [e.kind] },
      { k: "sev", label: "Hur ont?", type: "scale", min: 1, max: 5, value: e.sev, ends: ["lite", "väldigt"] },
      { k: "ts", label: "Började", type: "datetime", value: e.ts }, ...endFields(),
      { k: "note", label: "Anteckning", type: "text", value: e.note || "" }]; break;
    case "hives": title += " utslag"; fields = [
      { k: "ts", label: "Kom", type: "datetime", value: e.ts }, ...endFields(),
      { k: "sev", label: "Hur mycket utslag?", type: "scale", min: 1, max: 5, value: e.sev },
      { k: "itch", label: "Klåda", type: "scale", min: 0, max: 5, value: e.itch },
      { k: "areas", label: "Var?", type: "chips", multi: true, options: HIVE_AREAS, value: e.areas || [] },
      { k: "swell", label: "Svullnad?", type: "chips", multi: true, options: ["Läppar", "Ögonlock", "Händer/fötter", "Tunga/svalg", "Andningsbesvär"], value: e.swell || [] },
      { k: "trigger", label: "Möjlig utlösare", type: "chips", multi: true, options: ["Mat", "Citronsyra?", "Medicin/ASA?", "Värme/dusch", "Kyla", "Tryck/kläder", "Stress", "Träning", "Infektion", "Vet ej"], value: e.trigger || [] },
      { k: "note", label: "Anteckning", type: "text", value: e.note || "" }]; break;
    case "bp": title += " blodtryck"; fields = [
      { k: "sys", label: "Övre", type: "number", unit: "mmHg", value: e.sys }, { k: "dia", label: "Nedre", type: "number", unit: "mmHg", value: e.dia },
      { k: "pulse", label: "Puls", type: "number", unit: "slag/min", value: e.pulse }, { k: "arm", label: "Arm", type: "chips", options: ["Vänster", "Höger"], value: e.arm },
      { k: "ts", label: "Tid", type: "datetime", value: e.ts }, { k: "note", label: "Anteckning", type: "text", value: e.note || "" }]; break;
    case "food": title += " mat/dryck"; fields = [
      { k: "cat", label: "Typ", type: "chips", options: FOOD_CATS, value: e.cat }, { k: "what", label: "Vad?", type: "text", value: e.what || "" },
      { k: "items", label: "Innehöll", type: "chips", multi: true, options: FOOD_ITEMS, value: e.items || [] },
      { k: "size", label: "Portion", type: "chips", options: ["Liten", "Normal", "Stor"], value: e.size || "Normal" },
      { k: "ts", label: "Tid", type: "datetime", value: e.ts },
      { k: "exc", label: "Undantag (kunde inte styra det)", type: "toggle", value: !!e.exc },
      { k: "excReason", label: "Orsak", type: "chips", options: EXC_REASONS, value: e.excReason || null }]; break;
    case "med": title += " medicin"; fields = [
      { k: "name", label: "Medicin", type: "text", value: e.name }, { k: "dose", label: "Dos", type: "text", value: e.dose || "" },
      { k: "ts", label: "Tid", type: "datetime", value: e.ts }]; break;
    case "note": title += " anteckning"; fields = [
      { k: "text", label: "Text", type: "textarea", rows: 4, value: e.text }, { k: "ts", label: "Tid", type: "datetime", value: e.ts }]; break;
    case "craving": title += " sug"; fields = [
      { k: "ok", label: "Klarade du dig utan prilla?", type: "chips", options: [{ v: true, l: "Ja" }, { v: false, l: "Nej" }], value: e.ok },
      { k: "ts", label: "Tid", type: "datetime", value: e.ts }]; break;
    case "snus": title += " prilla"; fields = [{ k: "ts", label: "Tid", type: "datetime", value: e.ts },
      { k: "exc", label: "Undantag (kunde inte styra det)", type: "toggle", value: !!e.exc },
      { k: "excReason", label: "Orsak", type: "chips", options: EXC_REASONS, value: e.excReason || null }]; break;
    default: title += " tid"; fields = [{ k: "ts", label: "Tid", type: "datetime", value: e.ts }];
  }
  const v = await formModal(title, fields, { validate: x => {
    if (x.ended && x.end <= x.ts) return "Slut-tiden måste vara efter start-tiden";
    if (e.t === "sym" && !x.kinds?.length) return "Välj minst ett symtom";
    if (e.t === "bp" && (!x.sys || !x.dia)) return "Fyll i övre och nedre värdet";
    return null;
  } });
  if (!v) return false;
  const patch = { ...v };
  if ("ended" in v) { patch.end = v.ended ? v.end : null; delete patch.ended; }
  if (e.t === "sym") patch.kind = v.kinds[0];
  if ("exc" in v && !v.exc) patch.excReason = null;
  if (e.t === "med" && e.med !== "other" && v.name !== e.name) patch.med = "other";
  updEvent(e.id, patch);
  if (e.t === "sym" && patch.end && st().followup?.symId === e.id) { st().followup = null; save(); }
  done("Ändrat ✓");
  return true;
}
