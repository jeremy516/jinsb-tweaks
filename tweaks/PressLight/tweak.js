// PressLight: while the flashlight is on, a swipe on Camera Control (or how hard it is pushed) sets its brightness.
// Camera Control's force reaches SpringBoard in the _UIDynamicButton objects that its own full-press recognizer is
// given; the flashlight's brightness is SBUIFlashlightController's intensity. Original script.
const REC = "SBCaptureHardwareButtonFullPressRecognizer";
const quiet = fn => { try { return fn(); } catch (e) { return null; } };
const safe = (what, fn) => { try { return fn(); } catch (e) { log("PressLight: " + what + " failed: " + e); return null; } };
const number = (key, low, high, normal) => { const n = Number(pref(key)); return pref(key) !== null && n >= low && n <= high ? n : normal; };

const Light = cls("SBUIFlashlightController");
const light = () => Light && quiet(() => Light.sharedInstance());
let enabled = true, peak = 0, sent = -1, pressing = false, now = null, told = 0, scan = null, lit = false;

const isOn = () => { const l = light(); return !!l && Number(quiet(() => l.level())) > 0; };
function forceOf(buttons) {                     // the hardest force among the buttons of this event, 0...1 or more
  let most = null, about = "", slide = 0;
  const list = quiet(() => buttons.allObjects()) || [];
  for (const b of list) {
    let f = quiet(() => b._normalizedForce());
    if (f === null || f === undefined) f = quiet(() => b.valueForKey_("normalizedForce"));
    f = Number(f);
    if (!isFinite(f)) continue;
    if (most === null || f > most) most = f;
    const d = quiet(() => b._positionDelta()), at = quiet(() => b._position());
    if (d && d.length >= 2) { const x = Number(d[0]) || 0, y = Number(d[1]) || 0; slide += Math.abs(y) >= Math.abs(x) ? y : x; }
    if (told < 30) about = "at " + (at ? Array.from(at).map(v => Number(v).toFixed(3)).join(",") : at) + " moved " + (d ? Array.from(d).map(v => Number(v).toFixed(3)).join(",") : d) + " stage " + quiet(() => b._stage()) + " phase " + quiet(() => b._phase()) + " touching " + quiet(() => b._touching());
  }
  return { force: most, about, count: list.length, slide };
}
const least = () => number("least", 2, 50, 6) / 100;
const pushed = force => least() + (1 - least()) * Math.min(1, force / (number("full", 20, 100, 80) / 100));
function shine(to) {
  const l = light(); if (!l) return;
  const level = Math.max(least(), Math.min(1, to));
  if (Math.abs(level - sent) < 0.015) return;
  sent = level;
  if (quiet(() => l.respondsToSelector_("setIntensity:width:animated:"))) l.setIntensity_width_animated_(level, Number(quiet(() => l.width())) || 0, false);
  else l.setLevel_(Math.max(1, Math.round(level * 4)));   // older kind: four steps
}
function heard(kind, buttons) {
  if (!enabled) return;
  const got = forceOf(buttons);
  if (told < 30) { told++; log("PressLight: " + kind + ", " + got.count + " button(s), force " + got.force + " " + got.about + (isOn() ? "" : " (flashlight off)")); }
  if (kind === "began") { peak = 0; sent = -1; pressing = true; now = null; }
  if (got.force === null || !isOn()) { if (kind === "ended") pressing = false; return; }
  if (kind === "ended") { pressing = false; if (peak > 0) log("PressLight: hardest push " + peak.toFixed(2)); return; }
  const how = pref("how") || "Swipe";
  if (how !== "Push" && got.slide) {            // a swipe along the button: brighter one way, dimmer the other
    if (now === null) now = Number(quiet(() => light().intensity())) || 0.5;
    now = Math.max(least(), Math.min(1, now + got.slide * (number("speed", 25, 400, 100) / 100) * (pref("reverse") ? -1 : 1)));
    shine(now);
  }
  if (how === "Swipe") return;
  if (got.force > peak) peak = got.force;
  if (got.force > 0.01 && !(how === "Both" && got.slide)) shine(pushed(pref("follow") ? got.force : peak));
}
if (!Light || !cls(REC)) log("PressLight: this iPhone has no Camera Control or no flashlight");
else {
  let n = 0;
  for (const [sel, kind] of [["_dynamicButtonsBegan:withEvent:", "began"], ["_dynamicButtonsChanged:withEvent:", "changed"],
                             ["_dynamicButtonsEnded:withEvent:", "ended"], ["_dynamicButtonsCancelled:withEvent:", "ended"]])
    if (hook(REC, sel, (self, orig, buttons) => { orig(); safe(kind, () => heard(kind, buttons)); }) !== false) n++;
  // The button's force sensor may rest when no camera is open: while the flashlight is on, ask iOS to keep it awake.
  const app = cls("UIApplication").sharedApplication();
  const button = () => quiet(() => app.respondsToSelector_("captureHardwareButton") ? app.valueForKey_("captureHardwareButton") : null);
  const wake = on => {
    if (on && !scan) { const b = button(); scan = b && quiet(() => b.requestActiveScanningModeForReason_("PressLight")); log("PressLight: flashlight on, button sensor " + (scan ? "kept awake" : "not asked (no button object)")); }
    if (!on && scan) { quiet(() => scan.invalidate()); scan = null; }
  };
  every(1, () => safe("watch", () => { const on = enabled && isOn(); if (on !== lit) { lit = on; wake(on); } }));
  onSwitch(on => { enabled = !!on; if (!enabled) { lit = false; safe("rest", () => wake(false)); } });
  log("PressLight: ready, " + n + " of 4 hooks");
}
