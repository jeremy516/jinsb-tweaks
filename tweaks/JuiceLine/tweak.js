// JuiceLine: the battery as a thin line along the edge of the screen, over everything.
// Original script. The overlay window (scene choice, level, rescue after a lock) follows
// the way jinsb's own NetHUD script does it.
const UIColor = cls("UIColor"), phone = cls("UIDevice").currentDevice();
const FIXED = { White: [0, 0, 1], Green: [0.37, 0.8, 0.9], Blue: [0.58, 0.8, 1], Pink: [0.92, 0.6, 1], Orange: [0.08, 0.9, 1] };

function number(key, least, most, other) {
  const raw = pref(key);
  if (raw === null || raw === undefined || raw === "") return other;
  const n = Number(raw);
  return n >= least && n <= most ? n : other;
}
function flag(key) { const v = pref(key); return v === null || v === undefined ? true : !!v; }

// SpringBoard has several scenes: take an active one with the role of an application.
function scene() {
  let best = null, most = -1;
  for (const s of cls("UIApplication").sharedApplication().connectedScenes().allObjects()) {
    if (!s.isKindOfClass_(cls("UIWindowScene"))) continue;
    const n = (s.activationState() === 0 ? 1 : 0) + (s.session().role() === "UIWindowSceneSessionRoleApplication" ? 2 : 0);
    if (n > most) { most = n; best = s; }
  }
  return best;
}

const screen = cls("UIScreen").mainScreen().bounds(), clear = UIColor.clearColor();
const first = scene(), empty = cls("UIWindow").alloc();
const win = first ? empty.initWithWindowScene_(first) : empty.initWithFrame_(screen);
const page = cls("UIViewController").alloc().init(), host = page.view();
const track = cls("UIView").alloc().init(), fill = cls("UIView").alloc().init();

win.setFrame_(screen); win.setWindowLevel_(100000000); win.setBackgroundColor_(clear); win.setUserInteractionEnabled_(false);
host.setBackgroundColor_(clear); host.setUserInteractionEnabled_(false); win.setRootViewController_(page);
track.setUserInteractionEnabled_(false); fill.setUserInteractionEnabled_(false);
track.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.18));
host.addSubview_(track); host.addSubview_(fill);

let on = true, drawn = "", pulsing = false, told = false, ticks = 0;

function pulse(want) {
  const layer = fill.layer();
  if (!want) { if (pulsing) layer.removeAnimationForKey_("pulse"); pulsing = false; return; }
  if (pulsing && layer.animationForKey_("pulse")) return;
  const a = cls("CABasicAnimation").animationWithKeyPath_("opacity");
  a.setFromValue_(1); a.setToValue_(0.35); a.setDuration_(0.9); a.setAutoreverses_(true); a.setRepeatCount_(1000000000);
  layer.addAnimation_forKey_(a, "pulse");
  pulsing = true;
}

function draw() {
  const level = Number(phone.batteryLevel()), state = Number(phone.batteryState());
  if (!(level >= 0)) {                        // iOS gives no level here
    if (!told) { told = true; log("JuiceLine: no battery level available"); }
    track.setHidden_(true); fill.setHidden_(true); drawn = "";
    return;
  }
  const charging = state === 2 || state === 3;
  const room = host.bounds(), thick = number("thickness", 1, 8, 3), bottom = pref("position") === "Bottom";
  const inset = Math.min(number("inset", 0, 100, 56), room[2] / 2 - 10);
  const long = room[2] - 2 * inset, y = bottom ? room[3] - thick : 0;
  const colour = pref("colour"), showTrack = flag("track");
  const now = [level.toFixed(2), room[2], room[3], thick, bottom, inset, colour, showTrack].join("|");
  if (now !== drawn) {
    drawn = now;
    const side = bottom ? 8 : 32;             // stay on the chosen edge when the screen turns
    track.setAutoresizingMask_(2 | side); fill.setAutoresizingMask_(2 | 4 | side);
    track.setFrame_([inset, y, long, thick]);
    fill.setFrame_([inset, y, Math.max(thick, long * level), thick]);
    track.layer().setCornerRadius_(thick / 2); fill.layer().setCornerRadius_(thick / 2);
    const c = FIXED[colour];                  // by charge: red (0) when empty to green (0.37) when full
    fill.setBackgroundColor_(c ? UIColor.colorWithHue_saturation_brightness_alpha_(c[0], c[1], c[2], 1)
                               : UIColor.colorWithHue_saturation_brightness_alpha_(0.37 * level, 0.85, 0.95, 1));
    track.setHidden_(!showTrack); fill.setHidden_(false);
  }
  pulse(charging && state === 2 && flag("pulse"));
}

function tick() {
  if (!on) return;
  if (!(++ticks & 1)) {                       // after a lock the window can be hidden, or its scene gone
    const s = win.windowScene(), lost = !s || s.activationState() === -1;
    if (lost) { const other = scene(); if (other) win.setWindowScene_(other); }
    if (lost || win.isHidden()) { win.setHidden_(false); drawn = ""; }
  }
  draw();
}

phone.setBatteryMonitoringEnabled_(true);
draw(); win.setHidden_(false);
every(2, tick);
onPrefs(() => { drawn = ""; if (on) draw(); });
onSwitch(state => {
  on = !!state;
  win.setHidden_(!on);
  if (on) { drawn = ""; draw(); } else pulse(false);
});
log("JuiceLine: ready");
