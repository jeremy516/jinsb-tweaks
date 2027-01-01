// IslandPal: a little pet on the Dynamic Island or on the Home bar. It walks about, sits, hops and naps, over every
// app, and likes to be tapped. Original script; the pet is an emoji, so there are no pictures to load.
const PETS = { Cat: "🐈", Dog: "🐕", Rabbit: "🐇", Duck: "🦆", Turtle: "🐢", Hedgehog: "🦔", Pig: "🐖", Dinosaur: "🦕", Penguin: "🐧", Chick: "🐥" };
const app = cls("UIApplication").sharedApplication(), UIColor = cls("UIColor"), UIFont = cls("UIFont");
const quiet = fn => { try { return fn(); } catch (e) { return null; } };
const safe = (what, fn) => { try { return fn(); } catch (e) { log("IslandPal: " + what + " failed: " + e); return null; } };
const has = (o, sel) => !!quiet(() => o && o.respondsToSelector_(sel));
const same = (a, b) => !!a && !!b && !!quiet(() => a.isEqual_(b));
const rand = (low, high) => low + Math.random() * (high - low);
const number = (key, low, high, other) => { const v = pref(key), n = Number(v); return v !== null && v !== "" && n >= low && n <= high ? n : other; };

let enabled = true, locked = false, landscape = false;
const pets = [];                                // { win, holder, body, bubble, x, until, state }

function windowScene() {
  const m = has(app, "windowSceneManager") ? quiet(() => app.windowSceneManager()) : null;
  for (const sel of ["activeDisplayWindowScene", "embeddedDisplayWindowScene"]) {
    const s = m && has(m, sel) ? quiet(() => m[sel]()) : null;
    if (s) return s;
  }
  for (const s of quiet(() => app.connectedScenes().allObjects()) || []) if (quiet(() => s.isKindOfClass_(cls("UIWindowScene")))) return s;
  return null;
}
function screen() { const b = cls("UIScreen").mainScreen().bounds(); return [b[2], b[3]]; }
const onIsland = () => pref("place") !== "On the Home bar";
const size = () => number("size", 10, 44, 18);
// Where it stands: inside the island, on its lower edge (the island is 118 points wide and reaches from 11 to 48 from
// the top; above it there is no room for a pet), or on the Home bar at the bottom.
function ground() {
  const [sw, sh] = screen(), s = size(), lift = number("lift", -30, 30, 0);
  if (onIsland()) return { y: 44 - lift, from: sw / 2 - 53, to: sw / 2 + 53 - s, speed: 14 };
  return { y: sh - 7 - lift, from: 10, to: sw - s - 10, speed: 28 };
}
const box = () => { const s = size(); return [Math.round(s * 1.9) + 4, s + 6]; };
const frameAt = x => { const g = ground(), [w, h] = box(); return [Math.round(x), g.y - h, w, h]; };

// A tap needs an object to tell: a view of a class of this tweak's own. (Where jinsb runs the script itself there is none, and the pet is only to look at.)
const Holder = typeof newClass === "function" ? safe("class", () => newClass("ClaudeIslandPalHolder", "UIView", {
  "ip_tap:": ["v24@0:8@16", self => safe("pet", () => petted(pets.find(p => same(p.holder, self))))],
})) : null;

function animate(seconds, curve, change) {      // (the block-based animations cannot be used from a script)
  const View = cls("UIView");
  View.beginAnimations_context_(null, null);
  try { View.setAnimationDuration_(seconds); View.setAnimationCurve_(curve); View.setAnimationBeginsFromCurrentState_(true); change(); } finally { View.commitAnimations(); }
}
function hop(p, height, seconds, times, key) {
  const a = cls("CABasicAnimation").animationWithKeyPath_("transform.translation.y");
  a.setFromValue_(0); a.setToValue_(-height); a.setDuration_(seconds); a.setAutoreverses_(true); a.setRepeatCount_(times);
  p.body.layer().addAnimation_forKey_(a, key);
}
function say(p, what) { p.bubble.setText_(what || ""); p.bubble.setHidden_(!what); }

function make() {
  const ws = windowScene();
  if (!ws) { log("IslandPal: no window scene"); return null; }
  const s = size(), [w, h] = box(), g = ground();
  const p = { x: rand(g.from, g.to), until: 0, state: "idle" };
  p.win = cls("UIWindow").alloc().initWithWindowScene_(ws);
  p.win.setWindowLevel_(100000000); p.win.setBackgroundColor_(UIColor.clearColor());
  p.win.setFrame_(frameAt(p.x));
  p.holder = (Holder || cls("UIView")).alloc().initWithFrame_([0, 0, w, h]);
  p.holder.setBackgroundColor_(UIColor.clearColor());
  const custom = String(pref("custom") || "").trim();
  p.body = cls("UILabel").alloc().initWithFrame_([0, h - s - 4, s + 4, s + 4]);
  p.body.setText_(custom || PETS[pref("pet")] || PETS.Cat); p.body.setFont_(UIFont.systemFontOfSize_(s)); p.body.setTextAlignment_(1);
  p.bubble = cls("UILabel").alloc().initWithFrame_([s + 2, 0, Math.round(s * 0.9), Math.round(s * 0.8)]);
  p.bubble.setFont_(UIFont.systemFontOfSize_(Math.max(7, Math.round(s * 0.55)))); p.bubble.setTextAlignment_(1); p.bubble.setHidden_(true);
  p.holder.addSubview_(p.body); p.holder.addSubview_(p.bubble);
  if (Holder) p.holder.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(p.holder, "ip_tap:"));
  p.win.addSubview_(p.holder);
  return p;
}
function face(p, right) { p.body.setTransform_([right ? -1 : 1, 0, 0, 1, 0, 0]); }    // (the animals of the emoji look to the left)

function next(p) {
  const now = Date.now(), g = ground(), s = size(), hour = new Date().getHours(), night = hour >= 22 || hour < 7;
  p.body.layer().removeAnimationForKey_("walk");
  say(p, "");
  const r = Math.random(), sleepy = night ? 0.45 : 0.12;
  if (r < sleepy) {                             // a nap
    p.state = "sleep"; say(p, "💤"); p.until = now + rand(6000, night ? 20000 : 11000);
  } else if (r < sleepy + 0.16) {               // two hops on the spot
    p.state = "hop"; hop(p, s * 0.45, 0.2, 2, "hop"); p.until = now + 1300;
  } else if (r < sleepy + 0.38) {               // sitting and looking about
    p.state = "idle"; if (Math.random() < 0.5) face(p, Math.random() < 0.5); p.until = now + rand(1500, 4500);
  } else {                                      // a walk
    const to = rand(g.from, g.to), far = Math.abs(to - p.x);
    if (far < 6) { p.state = "idle"; p.until = now + 1200; return; }
    const seconds = far / g.speed;
    p.state = "walk"; face(p, to > p.x);
    hop(p, Math.max(1, s * 0.08), 0.16, 100000, "walk");
    animate(seconds, 3, () => p.win.setFrame_(frameAt(to)));       // 3 = at one speed
    p.x = to; p.until = now + seconds * 1000 + rand(300, 1200);
  }
}
function petted(p) {
  if (!p) return;
  p.body.layer().removeAnimationForKey_("walk");
  say(p, "❤️"); hop(p, size() * 0.6, 0.18, 2, "hop");
  p.state = "loved"; p.until = Date.now() + 1600;
}

function visible() { return enabled && !landscape && (!locked || pref("lock") !== false); }
function show() { const on = visible(); for (const p of pets) if (quiet(() => p.win.isHidden()) !== !on) p.win.setHidden_(!on); }
function rebuild() {
  for (const p of pets.splice(0)) quiet(() => p.win.setHidden_(true));
  if (!enabled) return;
  for (let i = 0, n = number("count", 1, 3, 1); i < n; i++) { const p = safe("pet", make); if (p) pets.push(p); }
  show();
}

hook("SBLockStateAggregator", "_updateLockState", (self, orig) => { orig(); locked = Number(quiet(() => self.lockState())) !== 0; safe("show", show); });
hook("SBWallpaperController", "activeInterfaceOrientationDidChangeToOrientation:willAnimateWithDuration:fromOrientation:", (self, orig, to) => {
  orig(); landscape = Number(to) >= 3; safe("show", show);
});
locked = !!quiet(() => cls("SBLockScreenManager").sharedInstance().isUILocked());
every(0.5, () => {
  if (!visible()) return;
  const now = Date.now();
  for (const p of pets) if (now >= p.until) safe("move", () => next(p));
});
every(6, () => safe("show", () => {              // after a lock a window can be hidden, or its scene gone
  for (const p of pets) {
    const s = quiet(() => p.win.windowScene());
    if (!s || quiet(() => s.activationState()) === -1) { const now = windowScene(); if (now) quiet(() => p.win.setWindowScene_(now)); }
  }
  show();
}));
onPrefs(() => safe("settings", rebuild));
onSwitch(on => { enabled = !!on; safe("switch", rebuild); });
after(1, () => safe("start", rebuild));
log("IslandPal: ready" + (Holder ? "" : " (taps off: needs \"Stay without jinsb\")"));
