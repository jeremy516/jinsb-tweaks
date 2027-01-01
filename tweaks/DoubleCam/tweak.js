// DoubleCam: Camera Control with separate actions for one click and two clicks.
// Original script. Class and selector names were learned from CameraClick (elixss,
// John Herry), CameraTorch (elixss, martinn000) and Camera Remap (xandergreer).
const HOLD = 1000;          // iOS never reaches this many clicks, so it waits for us
const COUNT = "clickCountToActivateApp";
const LEFT = "remainingClicksDownToActivateApp";

const app = cls("UIApplication").sharedApplication();
let enabled = true, saved = null, clicks = 0, turn = 0;
let ignore = false, launching = false;

function button() {
  return app.respondsToSelector_("captureHardwareButton")
    ? app.valueForKey_("captureHardwareButton") : null;
}
function coordinator() {
  return app.respondsToSelector_("appIntentsCoordinator") ? app.appIntentsCoordinator() : null;
}

// Stop iOS opening the camera itself. Re-checked on each press, in case Settings changed it.
function arm(b) {
  const now = Number(b.valueForKey_(COUNT));
  if (now === HOLD) {       // still held from an earlier load of this script
    if (saved === null) saved = 1;
    return true;
  }
  if (!(now >= 1)) return false;
  saved = now;
  b.setValue_forKey_(HOLD, COUNT);
  return true;
}
function disarm() {
  turn++; clicks = 0; ignore = false; launching = false;
  const b = button();
  if (b && saved !== null) b.setValue_forKey_(saved, COUNT);
  saved = null;
}

function openApp(id) {
  if (!id) return log("DoubleCam: no app ID set");
  if (app.respondsToSelector_("launchApplicationWithIdentifier:suspended:"))
    return app.launchApplicationWithIdentifier_suspended_(id, false);
  cls("LSApplicationWorkspace").defaultWorkspace().openApplicationWithBundleID_(id);
}
function openCamera() {
  const b = button();
  let id = null;
  try { id = b.valueForKeyPath_("configurationCoordinator.associatedAppBundleIdentifier"); } catch (e) {}
  id = id || "com.apple.camera";
  if (b && b.respondsToSelector_("simulateClickActivationLaunchForBundleIdentifier:completion:")) {
    launching = true;       // a simulated click must not count as a real one
    after(0.3, () => { launching = false; });
    b.simulateClickActivationLaunchForBundleIdentifier_completion_(id, null);
  } else openApp(id);
}

function simple(selector, method, what) {
  if (app.respondsToSelector_(selector)) app[method]();
  else log("DoubleCam: " + what + " not available");
}

// n is 1 for a single click, 2 for a double click
const actions = {
  "Open Camera": () => openCamera(),
  "Screenshot": () => simple("takeScreenshot", "takeScreenshot", "screenshot"),
  "Lock": () => simple("_simulateLockButtonPress", "_simulateLockButtonPress", "lock"),
  "Nothing": () => {},
  "Flashlight": () => {
    const c = coordinator();
    const m = c && c.valueForKey_("flashlightActivityManager");
    if (m && m.respondsToSelector_("flashlightActivityElementRequestsTogglingFlashlight:"))
      m.flashlightActivityElementRequestsTogglingFlashlight_(null);
    else log("DoubleCam: flashlight not available");
  },
  "Mute ring": () => {
    const c = coordinator();
    const r = c && c.valueForKey_("ringerControl");
    if (r && r.respondsToSelector_("setRingerMuted:withFeedback:reason:clientType:"))
      r.setRingerMuted_withFeedback_reason_clientType_(!r.valueForKey_("ringerMuted"), true, "DoubleCam", 0);
    else log("DoubleCam: silent mode not available");
  },
  "Launch an app": n => openApp(String(pref("app" + n) || "").trim()),
  "Run a Shortcut": n => {
    const name = String(pref("shortcut" + n) || "").trim();
    if (!name) return log("DoubleCam: no shortcut name set");
    const url = cls("NSURL").URLWithString_("shortcuts://run-shortcut?name=" + encodeURIComponent(name));
    if (app.respondsToSelector_("openURL:options:completionHandler:"))
      return app.openURL_options_completionHandler_(url, {}, null);
    const w = cls("LSApplicationWorkspace").defaultWorkspace();
    if (w.respondsToSelector_("openURL:")) w.openURL_(url);
    else log("DoubleCam: cannot open shortcuts");
  }
};

function safely(what, fn) {
  try { fn(); } catch (e) { log("DoubleCam: " + what + " failed: " + e); }
}

function run(n) {
  const act = actions[pref(n === 1 ? "single" : "double")] || actions[n === 1 ? "Open Camera" : "Flashlight"];
  safely(n === 1 ? "single click" : "double click", () => act(n));
}

function pressed(b) {
  // iOS did not count this press (for example, it was the shutter in Camera): leave it alone
  if (Number(b.valueForKey_(LEFT)) === Number(b.valueForKey_(COUNT))) return;
  if (ignore) return;
  clicks++;
  const mine = ++turn, wait = Number(pref("wait")) || 0.35;
  if (clicks >= 2) {
    clicks = 0;
    ignore = true;          // a stray third click should not open the camera
    after(wait, () => { ignore = false; });
    run(2);
  } else {
    after(wait, () => {
      if (mine !== turn || !enabled) return;
      clicks = 0;
      run(1);
    });
  }
}

const first = button();
if (!first || !cls("SBCaptureHardwareButton")) {
  log("DoubleCam: this iPhone has no Camera Control");
} else {
  safely("setup", () => arm(first));
  hook("SBCaptureHardwareButton", "_handleButtonDownAtTimestamp:isAccessibilityEvent:", (self, orig) => {
    let ready = false;
    safely("arm", () => { ready = enabled && arm(self); });
    orig();
    if (ready && !launching) safely("press", () => pressed(self));
  });
  onSwitch(on => {
    enabled = !!on;
    safely("switch", () => { if (enabled) arm(button()); else disarm(); });
  });
  log("DoubleCam: ready");
}

// Flashlight brightness: while the flashlight is on, a swipe on Camera Control (or how hard it is pushed) sets it.
// The button's position and force reach SpringBoard in the _UIDynamicButton objects its full-press recognizer is given.
try { (() => {
  const REC = "SBCaptureHardwareButtonFullPressRecognizer";
  const quiet = fn => { try { return fn(); } catch (e) { return null; } };
  const safe = (what, fn) => { try { return fn(); } catch (e) { log("DoubleCam light: " + what + " failed: " + e); return null; } };
  const number = (key, low, high, normal) => { const n = Number(pref(key)); return pref(key) !== null && n >= low && n <= high ? n : normal; };

  const Light = cls("SBUIFlashlightController");
  const light = () => Light && quiet(() => Light.sharedInstance());
  let peak = 0, sent = -1, pressing = false, now = null, armed = false, told = 0, scan = null, lit = false;

  const isOn = () => { const l = light(); return !!l && Number(quiet(() => l.level())) > 0; };
  function forceOf(buttons) {                     // the hardest force among the buttons of this event, 0...1 or more
    let most = null, about = "", slide = 0, staged = false;
    const list = Array.isArray(buttons) ? buttons : quiet(() => buttons.allObjects()) || [];
    for (const b of list) {
      let f = quiet(() => b._normalizedForce());
      if (f === null || f === undefined) f = quiet(() => b.valueForKey_("normalizedForce"));
      f = Number(f);
      if (!isFinite(f)) continue;
      if (most === null || f > most) most = f;
      const d = quiet(() => b._positionDelta()), at = quiet(() => b._position());
      if (d && d.length >= 2) { const x = Number(d[0]) || 0, y = Number(d[1]) || 0; slide += Math.abs(y) >= Math.abs(x) ? y : x; }
      if (Number(quiet(() => b._stage())) >= 1) staged = true;
    if (told < 30) about = "at " + (at ? Array.from(at).map(v => Number(v).toFixed(3)).join(",") : at) + " moved " + (d ? Array.from(d).map(v => Number(v).toFixed(3)).join(",") : d) + " stage " + quiet(() => b._stage()) + " phase " + quiet(() => b._phase()) + " touching " + quiet(() => b._touching());
    }
    return { force: most, about, count: list.length, slide, staged };
  }
  const least = () => number("lightLeast", 2, 50, 6) / 100;
  const pushed = force => least() + (1 - least()) * Math.min(1, force / (number("lightFull", 20, 100, 80) / 100));
  function shine(to) {
    const l = light(); if (!l) return;
    const level = Math.max(least(), Math.min(1, to));
    if (Math.abs(level - sent) < 0.015) return;
    sent = level;
    if (quiet(() => l.respondsToSelector_("setIntensity:width:animated:"))) l.setIntensity_width_animated_(level, Number(quiet(() => l.width())) || 0, false);
    else l.setLevel_(Math.max(1, Math.round(level * 4)));   // older kind: four steps
  }
  function heard(kind, buttons) {
    if (!enabled || pref("brightness") === false || pref("brightness") === 0) return;
    const got = forceOf(buttons);
    if (told < 30) { told++; log("DoubleCam light: " + kind + ", " + got.count + " button(s), force " + got.force + " " + got.about + (isOn() ? "" : " (flashlight off)")); }
    if (kind === "began") { peak = 0; sent = -1; pressing = true; now = null; armed = false; }
    if (got.force === null || !isOn()) { if (kind === "ended") pressing = false; return; }
    if (kind === "ended") { pressing = false; if (peak > 0) log("DoubleCam light: hardest push " + peak.toFixed(2)); return; }
    const how = pref("lightHow") || "Swipe";
    // Swipes count only once the button has been pressed lightly in this touch (unless that is switched off).
  if (got.staged || (got.force !== null && got.force >= number("lightPress", 5, 90, 15) / 100)) armed = true;
  const free = pref("lightNeedsPress") === false || pref("lightNeedsPress") === 0;
  if (how !== "Push" && got.slide && (armed || free)) {            // a swipe along the button: brighter one way, dimmer the other
      if (now === null) now = Number(quiet(() => light().intensity())) || 0.5;
      now = Math.max(least(), Math.min(1, now + got.slide * (number("lightSpeed", 25, 400, 100) / 100) * (pref("lightReverse") ? -1 : 1)));
      shine(now);
    }
    if (how === "Swipe") return;
    if (got.force > peak) peak = got.force;
    if (got.force > 0.01 && !(how === "Both" && got.slide)) shine(pushed(pref("lightFollow") ? got.force : peak));
  }
  if (!Light || !cls(REC)) log("DoubleCam light: this iPhone has no Camera Control or no flashlight");
  else {
    let n = 0;
    for (const [sel, kind] of [["_dynamicButtonsBegan:withEvent:", "began"], ["_dynamicButtonsChanged:withEvent:", "changed"],
                               ["_dynamicButtonsEnded:withEvent:", "ended"], ["_dynamicButtonsCancelled:withEvent:", "ended"]])
      if (hook(REC, sel, (self, orig, buttons) => { orig(); safe(kind, () => heard(kind, buttons)); }) !== false) n++;
    // The button's force sensor may rest when no camera is open: while the flashlight is on, ask iOS to keep it awake.
    const button = () => quiet(() => app.respondsToSelector_("captureHardwareButton") ? app.valueForKey_("captureHardwareButton") : null);
    // The recognizer above is told of full clicks only (seen on an iPhone 17, iOS 27.2). Light presses and swipes go
    // to whoever asks UIKit for the camera button: while the flashlight is on, that is an interaction of our own.
    let inter = null, keep = null, last = 0, seen = 0, own = null, offered = 0;
    // What iOS offers the click recogniser before it decides: shows whether light presses reach the Home Screen at all.
    hook(REC, "_shouldReceiveDynamicButton:", (self, orig, b) => {
      const r = orig();
      if (enabled && lit && offered < 12) { offered++; log("DoubleCam light: offered " + String(quiet(() => b.description()) || b).slice(0, 300)); }
      return r;
    });
    const listen = on => {
      if (!on) { if (inter) { quiet(() => inter.view().removeInteraction_(inter)); inter = null; if (own) quiet(() => own.setHidden_(true)); log("DoubleCam light: stopped listening to the button"); } return; }
      if (inter) return;
      const Inter = cls("_UIPhysicalButtonInteraction"), Config = cls("_UIPhysicalButtonConfiguration");
      if (!Inter || !Config || typeof newClass !== "function") return log("DoubleCam light: no way to listen for light presses here");
      const all = quiet(() => Config._cameraShutterConfigurations().allObjects()) || [], mine = [];
      for (const c of all) {
        const d = String(quiet(() => c.description()) || c);
        log("DoubleCam light: button kind " + d.slice(0, 160));
        if (!/button: cameraCapture/i.test(d)) continue;
        // the same button and behaviour, with the camera shutter's own options (without them nothing was delivered)
        const Opt = cls("_UIPhysicalButtonBehaviorCameraShutterOptions");
        const made = Opt && quiet(() => Config._configurationWithPhysicalButton_behavior_behaviorOptions_(c._button(), c._behavior(), Opt.behaviorOptions()));
        log("DoubleCam light: using " + String(quiet(() => (made || c).description()) || "").slice(0, 200));
        mine.push(made || c);
      }
      if (!mine.length) return log("DoubleCam light: no camera button kind among " + all.length);
      const Keeper = newClass("ClaudeDoubleCamLight", "NSObject", {
        "_physicalButtonInteraction:handleAction:withActiveActions:": ["v40@0:8@16@24@32", (self, orig, i, action) => safe("action", () => {
          const t = Date.now(), kind = t - last > 600 ? "began" : "changed"; last = t;
          if (seen < 8) { seen++; log("DoubleCam light: action " + String(quiet(() => action.description()) || action).slice(0, 400)); }
          if (kind === "began") heard("began", [action]);
          heard("changed", [action]);
        })]
      });
      keep = Keeper.alloc().init();
      // a small window of our own, above everything, so that no other window of iOS decides who gets the button
      if (!own) {
        let ws = null;
        for (const sc of quiet(() => app.connectedScenes().allObjects()) || []) if (quiet(() => sc.isKindOfClass_(cls("UIWindowScene")))) { ws = sc; break; }
        if (ws) { own = cls("UIWindow").alloc().initWithWindowScene_(ws); own.setFrame_([0, 0, 2, 2]); own.setWindowLevel_(100000000); own.setUserInteractionEnabled_(false); own.setBackgroundColor_(cls("UIColor").clearColor()); }
      }
      if (own) own.setHidden_(false);
      const view = own || quiet(() => app.valueForKey_("keyWindow")) || quiet(() => app.windows().firstObject());
      if (!view) return log("DoubleCam light: no window to listen from");
      inter = Inter.alloc().initWithConfigurations_delegate_(cls("NSSet").setWithArray_(mine), keep);
      quiet(() => inter._setWantsRelaxedVisibilityRequirement_(true));
      quiet(() => inter._setWantsSystemShellExclusivePriority_(true));
      quiet(() => inter._setName_("DoubleCam"));
      view.addInteraction_(inter);
      log("DoubleCam light: listening to the button (" + mine.length + " kind) from " + String(quiet(() => view.class())));
    };
    const wake = on => {
      safe("listen", () => listen(on));
      if (on && !scan) { const b = button(); scan = b && quiet(() => b.requestActiveScanningModeForReason_("DoubleCam")); log("DoubleCam light: flashlight on, button sensor " + (scan ? "kept awake" : "not asked (no button object)")); }
      if (!on && scan) { quiet(() => scan.invalidate()); scan = null; }
    };
    every(1, () => safe("watch", () => { const on = enabled && isOn(); if (on !== lit) { lit = on; wake(on); } }));
    log("DoubleCam light: ready, " + n + " of 4 hooks");
  }
})(); } catch (e) { log("DoubleCam light: not set up: " + e); }
