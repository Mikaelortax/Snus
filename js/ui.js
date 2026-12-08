// Gemensamt UI: toast, modal, formulär, ljud, vibration, notiser, wake lock
import { $, h, esc, toLocalInput, fromLocalInput } from "./util.js";

/* ---------- Toast ---------- */
let toastT = null;
export function toast(msg, ms = 3200) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms);
}

/* ---------- Modal ---------- */
let modalResolve = null;
export function closeModal(val) {
  $("#modal").classList.remove("show");
  document.body.classList.remove("noscroll");
  if (modalResolve) { const r = modalResolve; modalResolve = null; r(val); }
}
/** content: html-sträng eller nod. buttons: [{text, value, cls}] */
export function modal(title, content, buttons = [{ text: "OK", value: true, cls: "b-primary" }]) {
  if (modalResolve) closeModal(undefined);
  return new Promise(res => {
    modalResolve = res;
    $("#mTitle").textContent = title;
    const body = $("#mBody"); body.innerHTML = "";
    if (typeof content === "string") body.innerHTML = content; else if (content) body.append(content);
    const box = $("#mBtns"); box.innerHTML = "";
    buttons.forEach(b => box.append(h("button", { class: b.cls || "b-sec", onclick: () => closeModal(typeof b.value === "function" ? b.value() : b.value) }, b.text)));
    $("#modal").classList.add("show");
    document.body.classList.add("noscroll");
    $("#modal .sheet").scrollTop = 0;
  });
}
export function confirmBox(title, html, yes = "Ja", no = "Avbryt", danger = false) {
  return modal(title, html, [
    { text: yes, value: true, cls: danger ? "b-danger" : "b-primary" },
    { text: no, value: false, cls: "b-sec" }
  ]);
}

/* ---------- Formulär ----------
 fält: {k, label, type, value, ...}
 type: datetime | time | date | chips | scale | number | text | textarea | toggle | info
*/
export function buildForm(fields) {
  const wrap = h("div", { class: "form" });
  const getters = {};
  for (const f of fields) {
    if (f.type === "info") { wrap.append(h("div", { class: "finfo " + (f.cls || ""), html: f.html })); continue; }
    const row = h("div", { class: "frow" });
    if (f.label) row.append(h("label", { class: "flabel" }, f.label, f.hint ? h("span", { class: "fhint" }, " " + f.hint) : null));
    let get;
    if (f.type === "chips") {
      const sel = new Set(f.multi ? (f.value || []) : (f.value != null ? [f.value] : []));
      const box = h("div", { class: "chips" });
      f.options.forEach(o => {
        const opt = typeof o === "object" ? o : { v: o, l: o };
        const b = h("button", { type: "button", class: "chip" + (sel.has(opt.v) ? " on" : "") }, opt.l);
        b.onclick = () => {
          if (f.multi) { sel.has(opt.v) ? sel.delete(opt.v) : sel.add(opt.v); b.classList.toggle("on"); }
          else { sel.clear(); sel.add(opt.v); box.querySelectorAll(".chip").forEach(c => c.classList.remove("on")); b.classList.add("on"); }
          if (f.onchange) f.onchange(f.multi ? [...sel] : opt.v);
        };
        box.append(b);
      });
      row.append(box);
      get = () => f.multi ? [...sel] : ([...sel][0] ?? null);
    } else if (f.type === "scale") {
      const min = f.min ?? 0, max = f.max ?? 5;
      let val = f.value ?? null;
      const box = h("div", { class: "scale" });
      for (let i = min; i <= max; i++) {
        const b = h("button", { type: "button", class: "sc" + (val === i ? " on" : "") }, String(i));
        b.onclick = () => { val = i; box.querySelectorAll(".sc").forEach(c => c.classList.remove("on")); b.classList.add("on"); };
        box.append(b);
      }
      row.append(box);
      if (f.ends) row.append(h("div", { class: "scends" }, h("span", null, f.ends[0]), h("span", null, f.ends[1])));
      get = () => val;
    } else if (f.type === "toggle") {
      const inp = h("input", { type: "checkbox", class: "tgl" }); inp.checked = !!f.value;
      row.classList.add("frow-inline"); row.append(inp);
      get = () => inp.checked;
    } else if (f.type === "duration") {
      // Timmar + minuter, sparas som minuter
      const v0 = f.value === "" || f.value == null ? null : Number(f.value);
      const hi = h("input", { type: "number", inputmode: "numeric", min: 0, max: 24, placeholder: "0" });
      const mi = h("input", { type: "number", inputmode: "numeric", min: 0, max: 59, step: 5, placeholder: "0" });
      if (v0 != null) { hi.value = Math.floor(v0 / 60); mi.value = v0 % 60; }
      row.append(h("div", { class: "durrow" }, hi, h("span", { class: "unit" }, "tim"), mi, h("span", { class: "unit" }, "min")));
      if (f.presets) {
        const pr = h("div", { class: "chips small" });
        f.presets.forEach(p => {
          const lbl = p < 60 ? p + " min" : Math.floor(p / 60) + " h" + (p % 60 ? " " + p % 60 : "");
          pr.append(h("button", { type: "button", class: "chip", onclick: () => { hi.value = Math.floor(p / 60); mi.value = p % 60; } }, lbl));
        });
        row.append(pr);
      }
      get = () => {
        if (hi.value === "" && mi.value === "") return null;
        return (Number(hi.value) || 0) * 60 + (Number(mi.value) || 0);
      };
    } else if (f.type === "textarea") {
      const inp = h("textarea", { rows: f.rows || 3, placeholder: f.placeholder || "" }); inp.value = f.value || "";
      row.append(inp); get = () => inp.value.trim();
    } else {
      const typeMap = { datetime: "datetime-local", time: "time", date: "date", number: "number", text: "text" };
      const inp = h("input", { type: typeMap[f.type] || "text", placeholder: f.placeholder || "", inputmode: f.type === "number" ? "numeric" : null, min: f.min, max: f.max, step: f.step });
      if (f.type === "datetime") inp.value = toLocalInput(f.value || Date.now());
      else if (f.value != null) inp.value = f.value;
      if (f.presets) {
        const pr = h("div", { class: "chips small" });
        f.presets.forEach(p => pr.append(h("button", { type: "button", class: "chip", onclick: () => { inp.value = typeof p === "object" ? p.v : p; } }, typeof p === "object" ? p.l : String(p))));
        row.append(h("div", { class: "inrow" }, inp, f.unit ? h("span", { class: "unit" }, f.unit) : null), pr);
      } else row.append(f.unit ? h("div", { class: "inrow" }, inp, h("span", { class: "unit" }, f.unit)) : inp);
      get = () => {
        if (f.type === "datetime") return fromLocalInput(inp.value);
        if (f.type === "number") return inp.value === "" ? null : Number(String(inp.value).replace(",", "."));
        return inp.value;
      };
    }
    getters[f.k] = get;
    wrap.append(row);
  }
  wrap.values = () => { const o = {}; for (const k in getters) o[k] = getters[k](); return o; };
  return wrap;
}

/** Öppnar ett formulär i modal. Returnerar värden eller null. */
export async function formModal(title, fields, { submit = "Spara", validate, live } = {}) {
  const form = buildForm(fields);
  if (live) {
    // Sammanfattning som uppdateras medan man fyller i
    const box = h("div", { class: "livebox" });
    const upd = () => setTimeout(() => { box.innerHTML = live(form.values()) || ""; }, 0);
    form.prepend(box);
    form.addEventListener("input", upd); form.addEventListener("click", upd); form.addEventListener("change", upd);
    upd();
  }
  while (true) {
    const ok = await modal(title, form, [{ text: submit, value: true, cls: "b-primary" }, { text: "Avbryt", value: false }]);
    if (!ok) return null;
    const v = form.values();
    const err = validate ? validate(v) : null;
    if (!err) return v;
    toast(err);
  }
}

/* ---------- Ljud ---------- */
let audioCtx = null;
export function ensureAudio() {
  try {
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  } catch (e) { }
}
function tone(freq, start, dur, type, vol) {
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type || "sine"; o.frequency.value = freq;
  const t0 = audioCtx.currentTime + start;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol || 0.35, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
export function playSound(kind) {
  ensureAudio(); if (!audioCtx) return;
  try {
    if (kind === "warn") { tone(440, 0, .22, "square", .25); tone(330, .28, .22, "square", .25); tone(440, .56, .22, "square", .25); }
    else if (kind === "danger") { for (let i = 0; i < 4; i++) { tone(880, i * .3, .14, "sawtooth", .25); tone(587, i * .3 + .15, .14, "sawtooth", .25); } }
    else if (kind === "done") { [0, 1.4].forEach(o => { tone(660, o, .25, "sine", .4); tone(880, o + .3, .25, "sine", .4); tone(1175, o + .6, .5, "sine", .4); }); }
    else if (kind === "remind") { tone(784, 0, .18, "sine", .35); tone(988, .22, .3, "sine", .35); }
    else { tone(880, 0, .12, "sine", .25); tone(1320, .12, .18, "sine", .25); }
  } catch (e) { }
}
export function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }

/* ---------- Notiser ---------- */
let swReg = null;
export function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => { swReg = r; r.update().catch(() => { }); }).catch(() => { });
  // När en ny version tagit över: ladda om en gång så att nya filer används
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && swReg) swReg.update().catch(() => { }); });
}
/** Rensa sparade filer och ladda om – rör inte dina data */
export async function forceUpdate() {
  try {
    if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
    if ("serviceWorker" in navigator) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  } catch (e) { }
  location.replace(location.pathname + "?v=" + Date.now() + location.hash);
}
export function notifState() { return "Notification" in window ? Notification.permission : "unsupported"; }
export async function notify(title, body, tag = "snuskoll") {
  if (notifState() !== "granted") return false;
  const opts = { body, tag, renotify: true, requireInteraction: true, vibrate: [300, 150, 300], icon: "icon-192.png", badge: "icon-192.png" };
  try {
    if ("serviceWorker" in navigator) {
      const reg = swReg || await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 2000))]);
      if (reg) { await reg.showNotification(title, opts); return true; }
    }
    new Notification(title, opts); return true;
  } catch (e) { return false; }
}
export async function requestNotif() {
  const s = notifState();
  if (s === "unsupported") { toast("Notiser stöds inte här. På iPhone: lägg appen på hemskärmen och öppna den därifrån."); return; }
  if (s === "denied") { toast("Notiser är blockerade – tillåt dem i webbläsarens inställningar för sidan."); return; }
  const r = await Notification.requestPermission();
  if (r === "granted") { const ok = await notify("SnusKoll", "Notiser är aktiverade ✅"); toast(ok ? "Notiser aktiverade ✅" : "Tillstånd givet, men notisen visades inte – prova från hemskärmen."); }
}

/* ---------- Wake lock ---------- */
let wl = null;
export async function setWakeLock(on) {
  try {
    if (on && !wl && "wakeLock" in navigator && document.visibilityState === "visible") {
      wl = await navigator.wakeLock.request("screen");
      wl.addEventListener("release", () => { wl = null; });
    } else if (!on && wl) { await wl.release(); wl = null; }
  } catch (e) { wl = null; }
}
export const wakeLockSupported = () => "wakeLock" in navigator;
export const wakeLockActive = () => !!wl;

export { esc };
