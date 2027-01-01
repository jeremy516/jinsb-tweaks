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
