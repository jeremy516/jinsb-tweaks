// IslandPal: a little cat on the Dynamic Island or on the Home bar. It walks about, sits, hops and naps, over every
// app, and likes to be tapped. Original script and original pixel art: sprites.py draws the cat and prints the line
// below (each coat, each pose, as a PNG in base64). An emoji can stand in for the cat.
const SPRITES = {"Orange cat":{"stand":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAdElEQVR42mNgAAIrLaX/DGgAmxhWAFL4tW/Bf2QN2MSw6QPLg4hPi7yxYlwGwPSgGKCtbQzXCGPTxAAUzcgC/788APsbRIMwTBE2jGE4iAPTiGwAIYxhCLINJBuA7kd0F6G7DGcUI/sRWSEucZwJBBnjEwcAB9cUKLpQqSwAAAAASUVORK5CYII=","walk":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAd0lEQVR42mNgAAIrLaX/DGgAmxhWAFL4tW/Bf2QN2MTwGvBpkTdWjM8AkBxYHmaAtrYxXCOMjcsAmB6yDEDRjCzw/8sDsL9BNAjDFGHDGIaDODCNyAYQwhiGINtAsgHofkR3EbrL8GqGSaL7HWsgYotbYuIfpgYAvmEFeiCX2yAAAAAASUVORK5CYII=","blink":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAdElEQVR42mNgAAIrLaX/DGgAmxhWAFL4tW/Bf2QN2MSw6QPLg4hPi7yxYlwGwPRQ1wBtbWO4RhgbV9igyMEE/n95APY3iAZhmCJsGMNwEAemEdkAQhjDEGQbSDYA3Y/oLkJ3Gc4oRvYjskJc4jgTCDLGJw4ATCAW1Ps2zOkAAAAASUVORK5CYII=","loaf":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAaUlEQVR42mNgoAaw0lL6T4wYTs1f+xb8R9aATQybPrA8iPi0yBsrxmUATA+KAdraxnCNMDZNDEDRjCzw/8sDsL9BNAjDFGHDGIaDODCNyAYQwhiGINtAsgHofkR3EbrLcEYxLn9jwyD1ANF1AReW/qQvAAAAAElFTkSuQmCC","sleep":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAaUlEQVR42mNgoAaw0lL6T4wYTs1f+xb8R9aATQybPrA8iPi0yBsrxmUATA+KAdraxnCNMDZNDEDRjCzw/8sDsL9BNAjDFGHDGIaDODCNyAYQwhiGINtAsgHofkR3EbrLcEYxLn9jwyD1ANF1AReW/qQvAAAAAElFTkSuQmCC"},"Grey cat":{"stand":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAdElEQVR42mNgAAI9A4v/DGgAmxhWAFL4ecG6/8gasIlh0weWBxGzFqzGinEZANODYoCSihZcI4xNEwNQNCMLvPvwBexvEA3CMEXYMIbhIA5MI7IBhDCGIcg2kGwAuh/RXYTuMpxRjOxHZIW4xHEmEGSMTxwAPzEYZUyBbYAAAAAASUVORK5CYII=","walk":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAd0lEQVR42mNgAAI9A4v/DGgAmxhWAFL4ecG6/8gasInhNWDWgtVYMT4DQHJgeZgBSipacI0wNi4DYHrIMgBFM7LAuw9fwP4G0SAMU4QNYxgO4sA0IhtACGMYgmwDyQag+xHdReguw6sZJonud6yBiC1uiYl/mBoApFkJZc2eudkAAAAASUVORK5CYII=","blink":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAdElEQVR42mNgAAI9A4v/DGgAmxhWAFL4ecG6/8gasIlh0weWBxGzFqzGinEZANNDXQOUVLTgGmFsXGGDIgcTePfhC9jfIBqEYYqwYQzDQRyYRmQDCGEMQ5BtINkAdD+iuwjdZTijGNmPyApxieNMIMgYnzgA/BobT0W0cC8AAAAASUVORK5CYII=","loaf":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAaklEQVR42mNgoAbQM7D4T4wYTs2fF6z7j6wBmxg2fWB5EDFrwWqsGJcBMD0oBiipaME1wtg0MQBFM7LAuw9fwP4G0SAMU4QNYxgO4sA0IhtACGMYgmwDyQag+xHdReguwxnFuPyNDYPUAwAWhATshbITZwAAAABJRU5ErkJggg==","sleep":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAaklEQVR42mNgoAbQM7D4T4wYTs2fF6z7j6wBmxg2fWB5EDFrwWqsGJcBMD0oBiipaME1wtg0MQBFM7LAuw9fwP4G0SAMU4QNYxgO4sA0IhtACGMYgmwDyQag+xHdReguwxnFuPyNDYPUAwAWhATshbITZwAAAABJRU5ErkJggg=="},"Black cat":{"stand":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAc0lEQVR42mNgAAJxcZn/DGgAmxhWAFL4smvOf2QN2MSw6QPLgwgbGw+sGJcBMD0oBvy/4QXXCGPTxAAUzcgCMTFZYH+DaBCGKcKGMQwHcWAakQ0ghDEMQbaBZAPQ/YjuInSX4YxiZD8iK8QljjOBIGN84gCDHcR+gVUyKgAAAABJRU5ErkJggg==","walk":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAd0lEQVR42mNgAAJxcZn/DGgAmxhWAFL4smvOf2QN2MTwGmBj44EV4zMAJAeWhxnw/4YXXCOMjcsAmB6yDEDRjCwQE5MF9jeIBmGYImwYw3AQB6YR2QBCGMMQZBtINgDdj+guQncZXs0wSXS/Yw1EbHFLTPzD1AAAUjy6HVRcZewAAAAASUVORK5CYII=","blink":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAc0lEQVR42mNgAAJxcZn/DGgAmxhWAFL4smvOf2QN2MSw6QPLgwgbGw+sGJcBMD3UNeD/DS+4RhgbV9igyMEEYmKywP4G0SAMU4QNYxgO4sA0IhtACGMYgmwDyQag+xHdReguwxnFyH5EVohLHGcCQcb4xAETYMG88nGdXwAAAABJRU5ErkJggg==","loaf":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAaUlEQVR42mNgoAYQF5f5T4wYTs0vu+b8R9aATQybPrA8iLCx8cCKcRkA04NiwP8bXnCNMDZNDEDRjCwQE5MF9jeIBmGYImwYw3AQB6YR2QBCGMMQZBtINgDdj+guQncZzijG5W9sGKQeAIgOtxXhVcpYAAAAAElFTkSuQmCC","sleep":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAaUlEQVR42mNgoAYQF5f5T4wYTs0vu+b8R9aATQybPrA8iLCx8cCKcRkA04NiwP8bXnCNMDZNDEDRjCwQE5MF9jeIBmGYImwYw3AQB6YR2QBCGMMQZBtINgDdj+guQncZzijG5W9sGKQeAIgOtxXhVcpYAAAAAElFTkSuQmCC"},"White cat":{"stand":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAbElEQVR42mNgAIKo0IT/DGgAmxhWAFL4ffGm/8gasIlh0weWByv++gErxmUATA+KAdb5W+EaYWyaGICiGVkABED+hgGYImwYw3AQBx3gChecYYRuA8kGoPsRFyAUQyiBhKwQlzjOBIKM8YkDAEocY2cLS8jqAAAAAElFTkSuQmCC","walk":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAbklEQVR42mNgAIKo0IT/DGgAmxhWAFL4ffGm/8gasInhN+DrB6wYnwEgObA8zADr/K1wjTA2LgNgesgyAEUzsgAIgPwNAzBF2DCG4SAOOsAVLjjDCN0Gkg1A9yMuQJRmmCS637EGIra4JSb+YWoABhNPnll0SbEAAAAASUVORK5CYII=","blink":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAa0lEQVR42mNgAIKo0IT/DGgAmxhWAFL4ffGm/8gasIlh0weWByv++gErxmUATA91DbDO3wrXCGPjChsUOZgACID8DQMwRdgwhuEgDjrA5S2cXkS3gWQD0P2ICxAKYJRAQlaISxxnAkHG+MQBJ6hmYYwyO7kAAAAASUVORK5CYII=","loaf":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAYklEQVR42mNgoAaICk34T4wYTs3fF2/6j6wBmxg2fWB5sOKvH7BiXAbA9KAYYJ2/Fa4RxqaJASiakQVAAORvGIApwoYxDAdx0AGucMEZRug2kGwAuh9xAUIxxIDL39gwSD0An5NJtf1WtY4AAAAASUVORK5CYII=","sleep":"iVBORw0KGgoAAAANSUhEUgAAABAAAAALCAYAAAB24g05AAAAYklEQVR42mNgoAaICk34T4wYTs3fF2/6j6wBmxg2fWB5sOKvH7BiXAbA9KAYYJ2/Fa4RxqaJASiakQVAAORvGIApwoYxDAdx0AGucMEZRug2kGwAuh9xAUIxxIDL39gwSD0An5NJtf1WtY4AAAAASUVORK5CYII="}};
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
// On the island the cat is as small as it is drawn (11 points): that is all the room there is above it.
const size = () => onIsland() ? 11 : number("size", 10, 66, 22);
// Where it stands: on top of the island (118 points wide, its upper edge 11 from the top of the screen; the island
// itself is the camera's cut-out, where nothing can be shown), or on the Home bar at the bottom.
function ground() {
  const [sw, sh] = screen(), s = size(), lift = number("lift", -30, 30, 0);
  if (onIsland()) return { y: 12 - lift, from: sw / 2 - 57, to: sw / 2 + 57 - wide(), speed: 12 };
  return { y: sh - 7 - lift, from: 10, to: sw - wide() - 10, speed: 28 };
}
const coat = () => SPRITES[pref("pet")] || (pref("pet") === "Emoji" ? null : SPRITES["Orange cat"]);
const wide = () => coat() ? Math.round(size() * 16 / 11) : size() + 4;          // the body: the art is 16 x 11
const box = () => { const s = size(); return [wide() + Math.round(s * 0.9) + 2, s + 6]; };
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
  p.holder.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.5, 0.011));      // (a view with nothing in it gets no touches)
  const art = coat(), bw = wide();
  if (art) {                                    // the pictures of this coat, and a view that keeps their pixels sharp
    p.art = {};
    for (const pose of Object.keys(art)) p.art[pose] = cls("UIImage").imageWithData_(cls("NSData").alloc().initWithBase64EncodedString_options_(art[pose], 0));
    p.body = cls("UIImageView").alloc().initWithFrame_([0, h - s - 1, bw, s]);
    p.body.layer().setMagnificationFilter_("nearest");
    p.body.setImage_(p.art.stand);
  } else {
    p.body = cls("UILabel").alloc().initWithFrame_([0, h - s - 4, bw, s + 4]);
    p.body.setText_(String(pref("custom") || "").trim() || "🐈"); p.body.setFont_(UIFont.systemFontOfSize_(s)); p.body.setTextAlignment_(1);
  }
  p.bubble = cls("UILabel").alloc().initWithFrame_([bw, 0, Math.round(s * 0.9), Math.round(s * 0.8)]);
  p.bubble.setFont_(UIFont.systemFontOfSize_(Math.max(7, Math.round(s * 0.55)))); p.bubble.setTextAlignment_(1); p.bubble.setHidden_(true);
  p.holder.addSubview_(p.body); p.holder.addSubview_(p.bubble);
  if (Holder) p.holder.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(p.holder, "ip_tap:"));
  p.win.addSubview_(p.holder);
  return p;
}
function pose(p, name) {                        // stand, walk (two pictures in turn), blink, loaf, sleep
  if (!p.art) return;
  if (name === "walk") { p.body.setAnimationImages_([p.art.walk, p.art.stand]); p.body.setAnimationDuration_(0.34); p.body.startAnimating(); return; }
  if (p.body.isAnimating()) p.body.stopAnimating();
  p.body.setImage_(p.art[name] || p.art.stand);
}
function face(p, right) { p.body.setTransform_([right ? -1 : 1, 0, 0, 1, 0, 0]); }    // (the animals of the emoji look to the left)

function next(p) {
  const now = Date.now(), g = ground(), s = size(), hour = new Date().getHours(), night = hour >= 22 || hour < 7;
  p.body.layer().removeAnimationForKey_("walk");
  say(p, "");
  const r = Math.random(), sleepy = night ? 0.45 : 0.12;
  if (r < sleepy) {                             // a nap
    p.state = "sleep"; pose(p, "sleep"); say(p, "💤"); p.until = now + rand(6000, night ? 20000 : 11000);
  } else if (r < sleepy + 0.16) {               // two hops on the spot
    p.state = "hop"; pose(p, "stand"); hop(p, s * 0.45, 0.2, 2, "hop"); p.until = now + 1300;
  } else if (r < sleepy + 0.38) {               // sitting and looking about
    p.state = "idle"; if (Math.random() < 0.5) face(p, Math.random() < 0.5); p.until = now + rand(1500, 4500);
    const lying = Math.random() < 0.55;
    pose(p, lying ? "loaf" : "stand");
    if (!lying) { after(0.7, () => { if (p.state === "idle") pose(p, "blink"); }); after(0.85, () => { if (p.state === "idle") pose(p, "stand"); }); }
  } else {                                      // a walk
    const to = rand(g.from, g.to), far = Math.abs(to - p.x);
    if (far < 6) { p.state = "idle"; pose(p, "stand"); p.until = now + 1200; return; }
    const seconds = far / g.speed;
    p.state = "walk"; face(p, to > p.x);
    pose(p, "walk");
    if (!p.art) hop(p, Math.max(1, s * 0.08), 0.16, 100000, "walk");
    animate(seconds, 3, () => p.win.setFrame_(frameAt(to)));       // 3 = at one speed
    p.x = to; p.until = now + seconds * 1000 + rand(300, 1200);
  }
}
function petted(p) {
  if (!p) return;
  p.body.layer().removeAnimationForKey_("walk");
  pose(p, "stand"); say(p, "❤️"); hop(p, size() * 0.6, 0.18, 2, "hop");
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
