// SplitStack: apps in windows on the iPhone, in the way of the iPad. Drag the corner of an app inwards and it becomes
// a window; drag its title strip to move it, its corner to resize it, and flick it to the top or the bottom of the
// screen to give it that half.
// Original script. How an app is shown inside a window of SpringBoard (its scene, SpringBoard's own view for it,
// keeping it in front, the keyboard) follows MilkyWay as it is built into jinsb. The names for the app in front, app
// icons, going home, the lock state and the window that lets touches through were learned from PullOver Pro
// (c1d3r, Jond_ie).
if (typeof newClass !== "function") throw new Error("SplitStack needs \"Stay without jinsb\" (the gear on the Log tab)");

const TITLE = 32, GRIP = 52, MOST = 3, CORNER = [28, 76], HOME = 30, SLANT = [0.707, -0.707, 0.707, 0.707, 0, 0], MENU = "com.custom.splitstack.open";
const app = cls("UIApplication").sharedApplication(), UIColor = cls("UIColor");
const quiet = fn => { try { return fn(); } catch (e) { return null; } };
const safe = (what, fn) => { try { return fn(); } catch (e) { log("SplitStack: " + what + " failed: " + e); return null; } };
const has = (o, sel) => !!quiet(() => o && o.respondsToSelector_(sel));
const same = (a, b) => !!a && !!b && !!quiet(() => a.isEqual_(b));
function items(x) {
  if (Array.isArray(x)) return x;
  if (x && has(x, "allObjects")) return quiet(() => x.allObjects()) || [];
  const out = [];
  if (x && has(x, "objectAtIndex:")) for (let i = 0, n = Number(quiet(() => x.count())) || 0; i < n; i++) out.push(x.objectAtIndex_(i));
  return out;
}

let enabled = true, win = null, ghost = null, cornerWindow = null, corner = null;
let locked = false, landscape = false, move = null;
let ghostBack = null;                           // whether the outline shows that letting go would call the drag off
let keyTop = null;                              // the top edge of the keyboard while it is on screen
let frontApp = null;                            // the app that has the whole screen; null on the Home Screen
const wins = [];                                // the app windows, the one in front last:
                                                // { bid, scene, handle, manager, vc, view, inner, hold, size, was, released, frame, box, strip, grip }
const wanted = new Map(), seen = new Map();     // apps being opened: bid -> frame, bid -> scene

// ---- the screen ----
function windowScene() {
  const m = has(app, "windowSceneManager") ? quiet(() => app.windowSceneManager()) : null;
  for (const sel of ["activeDisplayWindowScene", "embeddedDisplayWindowScene"]) {
    const s = m && has(m, sel) ? quiet(() => m[sel]()) : null;
    if (s) return s;
  }
  let best = null, most = -1;
  for (const s of items(quiet(() => app.connectedScenes()))) {
    if (!quiet(() => s.isKindOfClass_(cls("UIWindowScene")))) continue;
    const n = (s.activationState() === 0 ? 1 : 0) + (s.session().role() === "UIWindowSceneSessionRoleApplication" ? 2 : 0);
    if (n > most) { most = n; best = s; }
  }
  return best;
}
function screen() { const b = cls("UIScreen").mainScreen().bounds(); return [b[2], b[3]]; }
const headroom = () => screen()[1] > 780 ? 56 : 24;      // the status bar, and the island

// ---- finding an app's scene ----
const idOf = x => has(x, "identifier") ? quiet(() => x.identifier()) : has(x, "sceneIdentifier") ? quiet(() => x.sceneIdentifier()) : null;
function isFor(id, bid) {                       // "sceneID:com.apple.mobilesafari-default" is for com.apple.mobilesafari
  const text = String(id || ""), at = text.indexOf(bid);
  return at >= 0 && !/[A-Za-z0-9.]/.test(text[at + bid.length] || "");
}
const sceneOf = x => !x ? null : has(x, "layerManager") ? x : has(x, "scene") ? quiet(() => x.scene()) : null;
function sceneManagers() {
  const out = [], ws = windowScene(), coord = cls("SBSceneManagerCoordinator"), main = cls("SBMainWorkspace");
  if (ws && has(ws, "sceneManager")) out.push(quiet(() => ws.sceneManager()));
  if (coord && has(coord, "mainDisplaySceneManager")) out.push(quiet(() => coord.mainDisplaySceneManager()));
  if (main && has(main, "sharedInstance")) out.push(quiet(() => main.sharedInstance().sceneManager()));
  return out.filter(Boolean);
}
function findScene(bid) {
  if (seen.has(bid)) return seen.get(bid);
  const fb = quiet(() => cls("FBSceneManager").sharedInstance());
  if (fb && has(fb, "sceneWithIdentifier:")) {
    const s = quiet(() => fb.sceneWithIdentifier_("sceneID:" + bid + "-default"));
    if (s && (!has(s, "isValid") || s.isValid())) return s;
  }
  const sm = has(app, "sceneManager") ? quiet(() => app.sceneManager()) : null;       // an app with several windows names its scenes differently
  if (sm && has(sm, "externalApplicationSceneHandlesForBundleIdentifiers:"))
    for (const h of items(quiet(() => sm.externalApplicationSceneHandlesForBundleIdentifiers_([bid])))) {
      const s = has(h, "sceneIfExists") ? quiet(() => h.sceneIfExists()) : null;
      if (s && (!has(s, "isValid") || s.isValid())) return s;
    }
  for (const key of ["_scenesByID", "_scenes"]) {           // a dictionary: identifier -> scene
    const d = fb ? quiet(() => fb.valueForKey_(key)) : null;
    if (!d || typeof d !== "object") continue;
    for (const id of Object.keys(d)) if (isFor(id, bid) && sceneOf(d[id])) return sceneOf(d[id]);
  }
  for (const m of sceneManagers()) for (const key of ["_persistentMapSceneIdentityToSceneHandle", "_transientMapSceneIdentityToSceneHandle"]) {
    const map = quiet(() => m.valueForKey_(key));
    const handles = !map ? [] : has(map, "objectEnumerator") ? items(quiet(() => map.objectEnumerator())) : has(map, "allValues") ? items(quiet(() => map.allValues())) : [];
    for (const h of handles) if (isFor(idOf(h), bid) && sceneOf(h)) return sceneOf(h);
  }
  return null;
}
function handleOf(scene) {
  const places = sceneManagers(), d = has(scene, "delegate") ? quiet(() => scene.delegate()) : null;
  if (d) places.push(d);
  for (const m of places) {
    if (!has(m, "existingSceneHandleForScene:")) continue;
    const h = quiet(() => m.existingSceneHandleForScene_(scene));
    if (h) return [h, m];
  }
  return [null, null];
}

// ---- what the app is told: in front, as large as its window, no room kept for the edges of the screen ----
function tune(m, p) {
  m.setForeground_(true);
  if (has(m, "setDeactivationReasons:")) m.setDeactivationReasons_(0);
  if (has(m, "setOccluded:")) m.setOccluded_(false);
  if (has(m, "setFrame:")) m.setFrame_([0, 0, p.size[0], p.size[1]]);
  if (p.was.insets && has(m, "setSafeAreaInsetsPortrait:")) {
    m.setSafeAreaInsetsPortrait_([0, 0, 0, 0]);
  }
  return m;
}
function push(p) {
  safe("settings", () => {
    const now = p.scene.settings(), f = has(now, "frame") ? quiet(() => now.frame()) : null;
    const fits = !f || (Math.round(f[2]) === Math.round(p.size[0]) && Math.round(f[3]) === Math.round(p.size[1]));
    if (fits && has(now, "isForeground") && now.isForeground()) return;
    p.scene.updateSettings_withTransitionContext_(tune(now.mutableCopy(), p), null);
  });
}
function release(p, background) {               // give the app back as it was
  p.released = true;
  safe("release", () => {
    const m = p.scene.settings().mutableCopy();
    if (background) m.setForeground_(false);
    if (p.was.frame && has(m, "setFrame:")) m.setFrame_(p.was.frame);
    if (p.was.insets && has(m, "setSafeAreaInsetsPortrait:")) m.setSafeAreaInsetsPortrait_(p.was.insets);
    p.scene.updateSettings_withTransitionContext_(m, null);
  });
}
const paneOf = scene => wins.find(p => same(p.scene, scene)) || null;

hook("FBScene", "updateSettings:withTransitionContext:completion:", (self, orig, settings, context, done) => {
  if (!wanted.size && !wins.length) return orig();
  if (wanted.size) { const id = idOf(self); for (const bid of wanted.keys()) if (isFor(id, bid)) seen.set(bid, self); }
  const p = paneOf(self);
  const m = p && !p.released && settings ? quiet(() => tune(settings.mutableCopy(), p)) : null;
  if (m) orig(m, context, done); else orig();
});
hook("FBSceneLayerManager", "_setLayers:", (self, orig, layers) => {
  orig();
  if (!wanted.size || !has(self, "scene")) return;
  const scene = quiet(() => self.scene()), id = scene ? idOf(scene) : null;
  for (const bid of wanted.keys()) if (isFor(id, bid)) seen.set(bid, scene);
});
hook("_UISceneHostingActivationStateHostComponent", "setForeground:", (self, orig, front) => {
  if (front || !wins.length) return orig();
  const scene = has(self, "hostScene") ? quiet(() => self.hostScene()) : null;
  const id = scene && has(scene, "persistentIdentifier") ? quiet(() => scene.persistentIdentifier()) : scene ? idOf(scene) : null;
  if (wins.some(p => !p.released && isFor(id, p.bid))) orig(true); else orig();
});
hook("SBApplication", "_didExitWithContext:", (self, orig) => {
  const bid = quiet(() => self.bundleIdentifier());
  orig();
  const p = wins.find(x => x.bid === bid);
  if (p) after(0, () => safe("close", () => closeWindow(p)));
});

// ---- the keyboard (MilkyWay's three steps) ----
function ours(window) { return wins.length > 0 && same(window, win); }
hook("SBKeyboardFocusCoordinator", "shouldAllowInteractionTrackingKeyboardFocusUpdateForWindow:", (self, orig, window) => ours(window) ? false : orig());
hook("SpringBoard", "_systemShellAllowsInteractionTrackingKeyboardFocusUpdateForWindow:", (self, orig, window) => ours(window) ? false : orig());
function listed(p, add) {
  if (!p.handle || !p.manager) return;
  for (const key of ["_externalApplicationSceneHandles", "_externalForegroundApplicationSceneHandles"]) {
    const set = quiet(() => p.manager.valueForKey_(key));
    if (set && has(set, "addObject:")) quiet(() => add ? set.addObject_(p.handle) : set.removeObject_(p.handle));
  }
  const sel = add ? "_addReportedForegroundExternalApplicationSceneHandle:" : "_removeReportedForegroundExternalApplicationSceneHandle:";
  if (has(p.manager, sel)) quiet(() => p.manager[sel.replace(":", "_")](p.handle));
}
function keyboard(p) {
  listed(p, true);
  safe("keyboard", () => {
    const Ext = cls("_UISceneEventDeferringExtension"), Part = cls("_UISceneEventDeferringHostComponent");
    if (!Ext || !Part || !has(p.scene, "conformsToExtension:")) return;
    const fresh = !p.scene.conformsToExtension_(Ext);
    if (fresh) p.scene.addExtension_(Ext);
    const part = p.scene.componentForExtension_ofClass_(Ext, Part);
    if (!part) return;
    part.setValue_forKey_(p.path, "_firstResponderTrackingSelectionPath");
    if (fresh) part.sceneDidActivate_(p.scene);
  });
}

// A window the keyboard would cover moves up above it, and back when the keyboard goes. The keyboard arbiter runs in
// SpringBoard and is told about the keyboard of every app; the app switcher gets its frame as well.
function animate(seconds, change) {             // (the block-based animations cannot be used from a script)
  const View = cls("UIView");
  View.beginAnimations_context_(null, null);
  try { View.setAnimationDuration_(seconds); View.setAnimationBeginsFromCurrentState_(true); change(); } finally { View.commitAnimations(); }
}
let toldKeys = false;
function relift(bid) {
  const top = headroom();
  let target = null;
  if (keyTop !== null) {
    target = bid ? wins.find(p => p.bid === bid || isFor(bid, p.bid)) || null : null;
    if (!target) for (const p of wins) if (p.frame[1] + p.frame[3] > keyTop + 20 && (!target || p.frame[1] + p.frame[3] >= target.frame[1] + target.frame[3])) target = p;
  }
  for (const p of wins) {
    const want = p === target ? Math.max(0, Math.min(p.frame[1] + p.frame[3] - keyTop, p.frame[1] - top)) : 0;
    if (want === (p.lift || 0) || (move && move.p === p)) continue;
    p.lift = want;
    if (want) raise(p);
    animate(0.25, () => p.box.setFrame_(lifted(p)));
  }
  covers();
}
function keyboardAt(source, up, frame, bid) {
  const [sw, sh] = screen(), f = frame || [0, 0, 0, 0];
  if (!toldKeys) { toldKeys = true; log("SplitStack: keyboard heard from the " + source + (bid ? ", of " + bid : "")); }
  const top = up && f[2] >= sw - 1 && f[1] > 100 && f[1] < sh - 100 ? f[1] : null;
  if (keysHidden) { if (top === keysWere) return; keysBack(); }          // it changed: what was hidden is over
  if (top === keyTop && !bid) return;
  keyTop = top;
  relift(bid);
}
hook("_UIKeyboardArbiterClientInputDestination", "_didHandleKeyboardClientChange:shouldConsiderSnapshottingKeyboard:isLocalEvent:", (self, orig, info) => {
  const handled = orig();
  if (wins.length && info) safe("keyboard", () => {
    const from = has(info, "sourceBundleIdentifier") ? quiet(() => info.sourceBundleIdentifier()) : has(info, "sourceSceneIdentityString") ? quiet(() => info.sourceSceneIdentityString()) : null;
    keyboardAt("arbiter", !!info.keyboardOnScreen() && !info.isFloating(), info.keyboardPosition(), from ? String(from) : null);
  });
  return handled;
});
hook("SBFluidSwitcherViewController", "_handleKeyboardFrameWillChange:", (self, orig, note) => {
  orig();
  if (wins.length || keyTop !== null) safe("keyboard", () => {
    const value = note.valueForKeyPath_("userInfo.UIKeyboardFrameEndUserInfoKey"), frame = !value || Array.isArray(value) ? value : value.CGRectValue();
    const sh = screen()[1];
    if (frame) keyboardAt("switcher", frame[1] < sh - 100 && frame[1] + frame[3] >= sh - 1, frame, null);
  });
});
// The button on a window's title strip. An app cannot be told from outside to put its keyboard away, so the button
// hides the keyboard itself: iOS draws it in a window of its own. Pressed again, or when the keyboard changes, it is back.
let keysHidden = false, keysWere = null, keysWindows = [], heardWindow = null, toldWindows = false;
const nameOf = x => String(quiet(() => x.class()) || "?");
hook("SBInputUISceneController", "scenePresenter:didPresentScene:", (self, orig, presenter, scene) => {
  orig();
  const w = has(presenter, "hostingWindowForScene:") ? quiet(() => presenter.hostingWindowForScene_(scene)) : null;
  if (w) heardWindow = w;
});
function everyWindow() {
  const out = [];
  for (const sc of items(quiet(() => app.connectedScenes()))) if (has(sc, "windows")) for (const w of items(quiet(() => sc.windows()))) out.push(w);
  return out;
}
function keyboardWindows() {                    // wherever iOS may keep it: asked for, heard of, or found by its name
  const out = [], add = w => { if (w && !out.some(o => same(o, w)) && !same(w, win) && !same(w, cornerWindow)) out.push(w); };
  const focus = has(app, "keyboardFocusController") ? quiet(() => app.keyboardFocusController()) : null;
  const input = focus && has(focus, "inputUISceneController") ? quiet(() => focus.inputUISceneController()) : null;
  add(input && has(input, "hostingWindow") ? quiet(() => input.hostingWindow()) : null);
  add(heardWindow);
  const all = everyWindow();                    // (by name only if iOS named none: the log showed it hides other windows too)
  if (!out.length) for (const w of all) if (/keyboard|inputui|inputwindow/i.test(nameOf(w))) add(w);
  if (!out.length && !toldWindows) {            // once: what there is, for the next version
    toldWindows = true;
    log("SplitStack: keyboard search: focus " + (focus ? nameOf(focus) : "none") + ", input " + (input ? nameOf(input) : "none") +
      ", heard " + (heardWindow ? "yes" : "no") + "; windows: " + all.map(w => nameOf(w) + "@" + Math.round(Number(quiet(() => w.windowLevel())) || 0) + (quiet(() => w.isHidden()) ? "h" : "")).slice(0, 40).join(" "));
    for (const p of wins) log("SplitStack: inside " + p.bid + ": " + items(quiet(() => p.view.subviews())).map(v => nameOf(v) + "[" + items(quiet(() => v.subviews())).map(nameOf).join(",") + "]").join(" "));
  }
  return out;
}
function keysBack() {                           // never leave the keyboard of the whole phone hidden
  if (!keysHidden) return;
  keysHidden = false;
  for (const w of keysWindows.splice(0)) quiet(() => w.setHidden_(false));
}
function keysDown(p) {
  if (!p) return;
  if (keysHidden) { keysBack(); keyTop = keysWere; log("SplitStack: keyboard shown again"); relift(p.bid); return; }
  const found = keyboardWindows().filter(w => !quiet(() => w.isHidden()));
  if (!found.length) return log("SplitStack: no keyboard window found");
  keysHidden = true; keysWere = keyTop; keysWindows = found;
  for (const w of found) w.setHidden_(true);
  log("SplitStack: keyboard hidden (" + found.map(nameOf).join(", ") + ")");
  keyTop = null;
  relift(null);
}

// ---- keeping the app's process awake ----
function hold(bid) {
  return safe("hold", () => {
    const a = cls("SBApplicationController").sharedInstance().applicationWithBundleIdentifier_(bid);
    const pid = a && has(a, "pid") ? Number(a.pid()) : 0;
    const Target = cls("RBSTarget"), Attr = cls("RBSLegacyAttribute"), Assertion = cls("RBSAssertion");
    if (!(pid > 0) || !Target || !Attr || !Assertion) return null;
    const h = Assertion.alloc().initWithExplanation_target_attributes_("SplitStack", Target.targetWithPid_(pid), [Attr.attributeWithReason_flags_(7, 1 | 2 | 8 | 32)]);
    return h && h.acquireWithError_(null) ? h : null;
  });
}

// ---- the windows ----
// One object is the target of every button and gesture of a window: its title strip.
const Strip = newClass("ClaudeSplitStackStrip", "UIView", {
  "ss_move:": ["v24@0:8@16", (self, orig, g) => safe("move", () => moved(owner(self), g))],
  "ss_size:": ["v24@0:8@16", (self, orig, g) => safe("resize", () => resized(owner(self), g))],
  "ss_close:": ["v24@0:8@16", self => safe("close", () => closeWindow(owner(self)))],
  "ss_full:": ["v24@0:8@16", self => safe("full screen", () => fullScreen(owner(self)))],
  "ss_corner:": ["v24@0:8@16", (self, orig, g) => safe("corner", () => cornered(g))],
  "ss_keys:": ["v24@0:8@16", self => safe("keyboard", () => keysDown(owner(self)))],
  "ss_front:": ["v24@0:8@16", self => safe("front", () => raise(owner(self)))],
});
// Touches beside the windows go on to what is below. SpringBoard has a window for that; without it, one of our own.
function overlay(ws) {
  const Pass = cls("SBFTouchPassThroughWindow");
  if (Pass && quiet(() => Pass.instancesRespondToSelector_("initWithWindowScene:role:debugName:")))
    return Pass.alloc().initWithWindowScene_role_debugName_(ws, null, "SplitStack");
  const Own = newClass("ClaudeSplitStackWindow", "UIWindow", {
    "pointInside:withEvent:": ["B40@0:8{CGPoint=dd}16@32", (self, orig, at) => !!ghost && !ghost.isHidden() || wins.some(p => inside(lifted(p), at))],
  });
  return Own.alloc().initWithWindowScene_(ws);
}
const inside = (f, at) => at[0] >= f[0] && at[1] >= f[1] && at[0] < f[0] + f[2] && at[1] < f[1] + f[3];
const owner = strip => wins.find(p => same(p.strip, strip)) || null;
function build() {
  if (win) return true;
  const ws = windowScene(), [w, h] = screen();
  if (!ws) { log("SplitStack: no window scene"); return false; }
  win = overlay(ws);
  win.setFrame_([0, 0, w, h]); win.setWindowLevel_(950); win.setBackgroundColor_(UIColor.clearColor());
  ghost = cls("UIView").alloc().initWithFrame_([0, 0, w, h]);          // where the window will be, while a corner is dragged
  ghost.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.3)); ghost.layer().setCornerRadius_(22);
  ghost.setUserInteractionEnabled_(false); ghost.setHidden_(true);
  win.addSubview_(ghost);
  return true;
}
// A short slanted bar with a dark edge, as in the corner of a window on the iPad. Hidden by a setting; it works all the same.
const marks = [];                               // { v, where, upright, outer }
const dotsHidden = () => !!pref("hideDots");
const handleScale = () => { const n = Number(pref("handleSize")); return n >= 40 && n <= 300 ? n / 100 : 1; };
const handleAlpha = () => { const n = Number(pref("handleAlpha")); return n >= 5 && n <= 100 ? n / 100 : 0.9; };
const onLeft = () => pref("handleSide") === "Left";
const cornerSize = () => { const k = Math.max(1, handleScale()); return [Math.round(CORNER[0] * k), Math.round(CORNER[1] * k)]; };
// A view that shows nothing at all gets no touches: what holds a handle is never quite clear.
const faint = () => UIColor.colorWithWhite_alpha_(0.5, 0.011);       // (grey: it shows on neither a dark nor a light app)
function solid(view) {                          // iOS takes a view for a hole where nothing is drawn: a tint too faint to see
  view.setBackgroundColor_(faint());            // (telling the layer to count as solid drew a dark box around the handle)
}
// Hidden, the handle is where it was, or the whole edge of the screen, as the setting says.
const EDGE = 18, wholeEdge = () => dotsHidden() && pref("hiddenArea") === "The whole edge";
function cornerFrame() {
  const [sw, sh] = screen(), top = headroom() + 60;
  if (wholeEdge()) return [onLeft() ? 0 : sw - EDGE, top, EDGE, sh - top - HOME - 50];
  const up = Number(pref("handleY")), [cw, ch] = cornerSize();
  return [onLeft() ? 0 : sw - cw, sh - (up >= 60 && up <= 600 ? up : 150) - ch / 2, cw, ch];
}
function styleMark(m) {                         // size, place and look, from the settings
  const k = handleScale(), [cx, cy] = m.where(), w = (m.outer ? 40 : 36) * k, h = (m.outer ? 11 : 7) * k;
  m.v.setTransform_([1, 0, 0, 1, 0, 0]);
  m.v.setFrame_(m.upright ? [cx - h / 2, cy - w / 2, h, w] : [cx - w / 2, cy - h / 2, w, h]);
  m.v.layer().setCornerRadius_(h / 2);
  if (!m.upright) m.v.setTransform_(SLANT);
  m.v.setAlpha_(handleAlpha()); m.v.setHidden_(dotsHidden());
}
function slanted(into, where, upright) {
  for (const outer of [false]) {                // (one plain bar: the dark edge around it looked like a frame)
    const v = cls("UIView").alloc().init();
    v.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.9));
    v.setUserInteractionEnabled_(false);
    into.addSubview_(v);
    const m = { v, where, upright: !!upright, outer };
    marks.push(m); styleMark(m);
  }
}
function dot(p, white, x, action) {
  const b = cls("UIButton").buttonWithType_(0);
  b.setFrame_([x, 0, 38, TITLE]);
  const mark = cls("UIView").alloc().initWithFrame_([10, TITLE / 2 - 9, 18, 18]);
  mark.setBackgroundColor_(white); mark.layer().setCornerRadius_(9); mark.setUserInteractionEnabled_(false);
  b.addSubview_(mark);
  b.addTarget_action_forControlEvents_(p.strip, action, 64);
  p.strip.addSubview_(b);
}
function frameWindow(p) {                       // the box around the app: title strip, the app, the corner to resize
  const [x, y, w, h] = p.frame;
  p.box = cls("UIView").alloc().initWithFrame_(p.frame);
  p.box.setBackgroundColor_(UIColor.blackColor()); p.box.setClipsToBounds_(true); p.box.layer().setCornerRadius_(18);
  p.strip = Strip.alloc().initWithFrame_([0, 0, w, TITLE]);
  p.strip.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.13, 1)); p.strip.setAutoresizingMask_(2);
  const pill = cls("UIView").alloc().initWithFrame_([w / 2 - 28, TITLE / 2 - 3, 56, 6]);
  pill.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.55)); pill.layer().setCornerRadius_(3);
  pill.setAutoresizingMask_(1 | 4); pill.setUserInteractionEnabled_(false);
  p.strip.addSubview_(pill);
  dot(p, UIColor.colorWithRed_green_blue_alpha_(1, 0.37, 0.34, 1), 4, "ss_close:");
  dot(p, UIColor.colorWithRed_green_blue_alpha_(0.16, 0.78, 0.25, 1), 42, "ss_full:");
  const keys = cls("UIButton").buttonWithType_(1);               // puts the keyboard away
  keys.setFrame_([w - 50, 0, 46, TITLE]); keys.setAutoresizingMask_(1); keys.setTintColor_(UIColor.colorWithWhite_alpha_(1, 0.85));
  const picture = quiet(() => cls("UIImage").systemImageNamed_("keyboard.chevron.compact.down"));
  if (picture) keys.setImage_forState_(picture, 0); else keys.setTitle_forState_("⌨︎", 0);
  keys.addTarget_action_forControlEvents_(p.strip, "ss_keys:", 64);
  p.strip.addSubview_(keys);
  p.strip.addGestureRecognizer_(cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(p.strip, "ss_move:"));
  p.grip = cls("UIView").alloc().initWithFrame_([w - GRIP, h - GRIP, GRIP, GRIP]);
  p.grip.setAutoresizingMask_(1 | 8); solid(p.grip);
  slanted(p.grip, () => [GRIP - 20, GRIP - 20]);
  p.grip.addGestureRecognizer_(cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(p.strip, "ss_size:"));
  // A touch inside an app goes straight to that app, and SpringBoard never hears of it. So a window that lies under
  // another one gets a cover over its app: a tap on it brings the window to the front, and the cover goes.
  p.cover = cls("UIView").alloc().initWithFrame_([0, TITLE, w, h - TITLE]);
  p.cover.setAutoresizingMask_(2 | 16); solid(p.cover); p.cover.setHidden_(true);
  p.cover.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(p.strip, "ss_front:"));
  p.path = cls("UIViewController").alloc().init();              // for the keyboard: where key events go on from
  p.box.addSubview_(p.strip);
}
function fit(frame) {                           // not smaller than it can be used, and its title strip stays in reach
  const [sw, sh] = screen(), top = headroom();
  const w = Math.round(Math.min(sw, Math.max(200, frame[2]))), h = Math.round(Math.min(sh - top, Math.max(220, frame[3])));
  return [Math.round(Math.min(sw - 80, Math.max(80 - w, frame[0]))), Math.round(Math.min(sh - TITLE - 40, Math.max(top, frame[1]))), w, h];
}
const lifted = p => [p.frame[0], p.frame[1] - (p.lift || 0), p.frame[2], p.frame[3]];     // where it is while the keyboard is up
function place(p) {                             // the window at p.frame, and the app as large as its part of it
  const [x, y, w, h] = p.frame;
  p.size = [w, h - TITLE];
  p.box.setFrame_(lifted(p));
  if (p.view) {
    p.view.setTransform_([1, 0, 0, 1, 0, 0]);
    if (p.vc && has(p.vc, "setContentReferenceSize:withContentOrientation:andContainerOrientation:"))
      quiet(() => p.vc.setContentReferenceSize_withContentOrientation_andContainerOrientation_(p.size, 1, 1));
    p.view.setFrame_([0, TITLE, w, h - TITLE]);
    for (const inner of p.inner) quiet(() => inner.setFrame_([0, 0, w, h - TITLE]));
  }
  push(p);
  covers();
}
function raise(p) {
  const at = wins.indexOf(p);
  if (at < 0) return;
  if (at !== wins.length - 1) { wins.splice(at, 1); wins.push(p); win.bringSubviewToFront_(p.box); }
  covers();
}
const meet = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
function covers() {                             // a cover for each window that another one lies over
  wins.forEach((p, i) => {
    if (!p.cover) return;
    const under = wins.slice(i + 1).some(q => meet(lifted(p), lifted(q)));
    if (p.covered !== under) { p.covered = under; p.cover.setHidden_(!under); }
  });
}
function shown() {
  if (!wins.length) keysBack();
  if (win) win.setHidden_(locked || (!wins.length && (!ghost || ghost.isHidden())));
  showCorner();
}
// Dragging the title strip moves the window. Let go at the top or the bottom edge, or flick it there, and it takes
// that half of the screen.
function moved(p, g) {
  if (!p) return;
  const state = Number(g.state());              // 1 began, 2 changed, 3 ended, 4 cancelled
  if (state === 1) { raise(p); p.frame = lifted(p); p.lift = 0; move = { p, from: p.frame.slice() }; return; }
  if (!move || move.p !== p) return;
  const t = g.translationInView_(win), f = move.from;
  if (state === 2) { p.box.setFrame_([f[0] + t[0], f[1] + t[1], f[2], f[3]]); return; }
  move = null;
  if (state !== 3) { place(p); return; }
  const [sw, sh] = screen(), top = headroom(), at = g.locationInView_(win)[1], speed = g.velocityInView_(win)[1];
  const half = Math.round((sh - top - HOME) / 2);          // (the bottom edge stays free: a drag that starts there is iOS's)
  if (at < top + 30 || speed < -1400) p.frame = [0, top, sw, half];
  else if (at > sh - 90 || speed > 1400) p.frame = [0, top + half, sw, sh - top - HOME - half];
  else p.frame = fit([f[0] + t[0], f[1] + t[1], f[2], f[3]]);
  place(p);
}
// Dragging the corner resizes it. While the finger moves the app is only stretched; it is told its new size at the end.
function resized(p, g) {
  if (!p) return;
  const state = Number(g.state());
  if (state === 1) { raise(p); p.frame = lifted(p); p.lift = 0; move = { p, from: p.frame.slice() }; return; }
  if (!move || move.p !== p) return;
  const t = g.translationInView_(win), f = move.from;
  const now = fit([f[0], f[1], f[2] + t[0], f[3] + t[1]]);
  now[0] = f[0]; now[1] = f[1];
  if (state === 2) {
    p.box.setFrame_(now);
    if (p.view) {
      const kx = now[2] / f[2], ky = (now[3] - TITLE) / (f[3] - TITLE);
      p.view.setTransform_([kx, 0, 0, ky, 0, 0]);
      p.view.setCenter_([now[2] / 2, TITLE + (now[3] - TITLE) / 2]);
    }
    return;
  }
  move = null;
  if (state === 3) p.frame = now;
  place(p);
}

// ---- opening and closing ----
function sceneView(p) {                         // SpringBoard's own view of the app; bare layers if it gives none
  const size = p.size;
  const native = safe("scene view", () => {
    if (!p.handle || !has(p.handle, "newSceneViewController")) return null;
    const c = p.handle.newSceneViewController();
    if (!c) return null;
    if (has(c, "setContentReferenceSize:withContentOrientation:andContainerOrientation:")) c.setContentReferenceSize_withContentOrientation_andContainerOrientation_(size, 1, 1);
    if (has(c, "setSceneResizesHostedContext:")) c.setSceneResizesHostedContext_(true);
    const view = c.view(), inner = has(c, "_sceneView") ? quiet(() => c._sceneView()) : null;
    if (!view) return null;
    for (const v of inner && !same(inner, view) ? [view, inner] : [view]) {
      v.setFrame_([0, 0, size[0], size[1]]);
      if (has(v, "setActive:")) v.setActive_(true);
      if (has(v, "setVisible:")) v.setVisible_(true);
      if (has(v, "setOcclusionState:inSteadyState:")) v.setOcclusionState_inSteadyState_(0, true);
      if (has(v, "setDisplayMode:animationFactory:completion:")) v.setDisplayMode_animationFactory_completion_(4, null, null);   // the running app, not its picture
      if (has(v, "_refresh")) v._refresh();
    }
    if (has(c, "setDisplayMode:animationFactory:completion:")) c.setDisplayMode_animationFactory_completion_(4, null, null);
    p.vc = c; if (inner && !same(inner, view)) p.inner.push(inner);
    return view;
  });
  if (native) return native;
  return safe("layer view", () => {
    const Box = cls("_UISceneLayerHostContainerView");
    if (!Box) return null;
    const box = quiet(() => Box.instancesRespondToSelector_("initWithScene:debugDescription:"))
      ? Box.alloc().initWithScene_debugDescription_(p.scene, "SplitStack") : Box.alloc().initWithScene_(p.scene);
    if (!box) return null;
    if (!items(quiet(() => box.subviews())).length && has(box, "_createHostViewForLayer:"))
      for (const layer of items(quiet(() => p.scene.layerManager().layers()))) {
        const v = quiet(() => box._createHostViewForLayer_(layer));
        if (v) { box.addSubview_(v); p.inner.push(v); }
      }
    return box;
  });
}
function attach(bid, scene, frame) {
  if (!enabled || !build()) return;
  const now = quiet(() => scene.settings()), [handle, manager] = handleOf(scene);
  const p = { bid, scene, handle, manager, vc: null, view: null, inner: [], hold: null, released: false, frame: fit(frame),
    was: { frame: now && has(now, "frame") ? quiet(() => now.frame()) : null,
           insets: now && has(now, "safeAreaInsetsPortrait") ? quiet(() => now.safeAreaInsetsPortrait()) : null } };
  p.size = [p.frame[2], p.frame[3] - TITLE];
  wins.push(p);
  push(p);
  p.view = sceneView(p);
  if (!p.view) { wins.pop(); release(p, true); log("SplitStack: could not show " + bid); shown(); return; }
  frameWindow(p);
  p.view.setClipsToBounds_(true);
  p.box.insertSubview_belowSubview_(p.view, p.strip);
  p.box.addSubview_(p.cover);
  p.box.addSubview_(p.grip);
  win.addSubview_(p.box);
  p.hold = hold(bid);
  place(p);
  shown();
  keyboard(p);
  log("SplitStack: " + bid + " in a window" + (p.vc ? "" : " (layers only)") + (handle ? "" : ", no scene handle"));
}
function defaultFrame() {
  const [sw, sh] = screen(), top = headroom(), n = wins.length;
  return [Math.round(sw * 0.05) + 14 * n, top + 24 + 34 * n, Math.round(sw * 0.9), Math.round(sh * 0.52)];
}
function openWindow(bid, frame) {
  if (!enabled || locked || !bid || wanted.has(bid)) return;
  const have = wins.find(p => p.bid === bid);
  if (have) { raise(have); return; }
  if (wins.length + wanted.size >= MOST) return log("SplitStack: " + MOST + " windows at most");
  wanted.set(bid, frame || defaultFrame()); seen.delete(bid);
  safe("launch", () => app.launchApplicationWithIdentifier_suspended_(bid, true));
  let tries = 0;
  const look = () => {
    const to = wanted.get(bid);
    if (!to) return;
    const scene = enabled ? findScene(bid) : null;
    if (scene) { wanted.delete(bid); seen.delete(bid); safe("open", () => attach(bid, scene, to)); return; }
    if (!enabled || ++tries > 30) { wanted.delete(bid); log("SplitStack: no scene found for " + bid); shown(); return; }
    after(0.3, look);
  };
  after(0.3, look);
}
function detach(p, background) {
  const at = wins.indexOf(p);
  if (at >= 0) wins.splice(at, 1);
  listed(p, false);
  if (p.hold) quiet(() => p.hold.invalidate());
  release(p, background);
  if (p.box) quiet(() => p.box.removeFromSuperview());
  if (p.vc && has(p.vc, "invalidate")) quiet(() => p.vc.invalidate());
  covers();
  shown();
}
function closeWindow(p) { if (p) detach(p, true); }
function fullScreen(p) {                        // the green button: the app takes the whole screen again
  if (!p) return;
  detach(p, false);
  safe("full screen", () => app.launchApplicationWithIdentifier_suspended_(p.bid, false));
}
function closeAll() {
  wanted.clear(); seen.clear(); move = null;
  for (const p of wins.slice()) detach(p, true);
  if (ghost) ghost.setHidden_(true);
  shown();
}

// ---- the corner of an app that has the whole screen: drag it inwards and the app becomes a window ----
function goHome() {
  if (has(app, "_simulateHomeButtonPressWithCompletion:")) app._simulateHomeButtonPressWithCompletion_(null);
  else if (has(app, "_simulateHomeButtonPress")) app._simulateHomeButtonPress();
  else log("SplitStack: cannot go to the Home Screen");
}
function windowed(bid, frame) {                 // an app that has the whole screen cannot be shown in a window as well: home first
  if (!bid || wanted.has(bid)) return;
  if (wins.length + wanted.size >= MOST) return log("SplitStack: " + MOST + " windows at most");
  log("SplitStack: " + bid + " becomes a window");
  wanted.set(bid, null);                        // (so that nothing else opens it meanwhile)
  safe("home", goHome);
  after(0.7, () => { if (wanted.get(bid) !== null) return; wanted.delete(bid); safe("open", () => openWindow(bid, frame)); });
}
function cornered(g) {
  const state = Number(g.state()), top = headroom(), [sw, sh] = screen();
  if (!frontApp || !build()) return;
  if (has(g, "translationInView:")) {           // the drag
    // The window reaches from the top corner on the far side to the finger.
    const at = g.locationInView_(win), frame = fit(onLeft() ? [at[0], top, sw - at[0], at[1] - top] : [0, top, at[0], at[1] - top]);
    frame[0] = onLeft() ? sw - frame[2] : 0; frame[1] = top;
    // Back at the edge it came from, the drag is called off: the outline turns red there, and letting go does nothing.
    const zone = Number(pref("cancelZone")), near = zone >= 10 && zone <= 120 ? zone : 30;
    const back = onLeft() ? at[0] < near : at[0] > sw - near;
    if (state === 1 || state === 2) {
      ghost.setFrame_(frame);
      if (back !== ghostBack) { ghostBack = back; ghost.setBackgroundColor_(back ? UIColor.colorWithRed_green_blue_alpha_(1, 0.25, 0.2, 0.3) : UIColor.colorWithWhite_alpha_(1, 0.3)); }
      if (ghost.isHidden()) { ghost.setHidden_(false); win.bringSubviewToFront_(ghost); shown(); }
      return;
    }
    ghost.setHidden_(true);
    const t = g.translationInView_(win);          // a touch that hardly moved is no drag
    if (state === 3 && !back && Math.abs(t[0]) + Math.abs(t[1]) >= 60) windowed(frontApp, frame); else shown();
    return;
  }
  if (state === 3 && !wholeEdge() && !!pref("tapHandle")) windowed(frontApp, defaultFrame());      // a tap, if the setting allows it
}
function showCorner() {
  const want = enabled && !locked && !landscape && !!frontApp && !wanted.size && pref("corner") !== false;
  if (!cornerWindow) {
    const ws = want ? windowScene() : null;
    if (!ws) return;
    cornerWindow = cls("UIWindow").alloc().initWithWindowScene_(ws);
    cornerWindow.setWindowLevel_(949); cornerWindow.setBackgroundColor_(UIColor.clearColor());
    // A swipe that starts at the bottom edge belongs to iOS (home, app switcher): the handle is on the right edge, above that.
    corner = Strip.alloc().initWithFrame_([0, 0, CORNER[0], CORNER[1]]);
    solid(corner);
    slanted(corner, () => { const [cw, ch] = cornerSize(), inset = 4 + 5.5 * handleScale(); return [onLeft() ? inset : cw - inset, ch / 2]; }, true);
    log("SplitStack: corner handle made");
    corner.addGestureRecognizer_(cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(corner, "ss_corner:"));
    corner.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(corner, "ss_corner:"));
    cornerWindow.addSubview_(corner);
  }
  const [sw, sh] = screen();
  if (want) { const f = cornerFrame(); cornerWindow.setFrame_(f); corner.setFrame_([0, 0, f[2], f[3]]); }
  if (quiet(() => cornerWindow.isHidden()) !== !want) cornerWindow.setHidden_(!want);
}
hook("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  frontApp = has(display, "bundleIdentifier") ? quiet(() => display.bundleIdentifier()) : null;
  const p = frontApp ? wins.find(x => x.bid === frontApp) : null;       // opened for real: it is no window any more
  if (p) safe("make way", () => detach(p, false));
  safe("corner", showCorner);
});
hook("SBLockStateAggregator", "_updateLockState", (self, orig) => {
  orig();
  locked = Number(quiet(() => self.lockState())) !== 0;
  safe("lock", shown);
});
hook("SBWallpaperController", "activeInterfaceOrientationDidChangeToOrientation:willAnimateWithDuration:fromOrientation:", (self, orig, to) => {
  orig();
  landscape = Number(to) >= 3;
  safe("corner", showCorner);
});

// ---- hold an icon: SplitStack Window (MilkyWay has an "Open in Window" of its own) ----
hook("SBIconView", "applicationShortcutItems", (self, orig) => {
  const list = orig(), Item = cls("SBSApplicationShortcutItem");
  if (!enabled || !Item) return list;
  const bid = has(self, "applicationBundleIdentifierForShortcuts") ? quiet(() => self.applicationBundleIdentifierForShortcuts()) : null;
  if (!bid) return list;
  const out = Array.isArray(list) ? list.slice() : [];
  for (const [type, title] of [[MENU, "SplitStack Window"]]) {
    const item = Item.alloc().init();
    item.setLocalizedTitle_(title); item.setBundleIdentifierToLaunch_(String(bid)); item.setType_(type);
    out.push(item);
  }
  return out;
});
function chosen(item, bid) {
  const type = item ? quiet(() => item.type()) : null;
  if (type !== MENU) return false;
  const target = bid || quiet(() => item.bundleIdentifierToLaunch());
  log("SplitStack: chosen from the menu: " + target);
  if (target) after(0.35, () => safe("open", () => openWindow(String(target), null)));   // once the menu is gone
  return true;
}
hook("SBHIconViewApplicationShortcutsContextMenuProvider", "shouldActivateApplicationShortcutItem:atIndex:forIconView:",
  (self, orig, item) => chosen(item, null) ? false : orig());
hook("+SBHIconViewApplicationShortcutsContextMenuProvider", "activateShortcut:withBundleIdentifier:forIconView:",
  (self, orig, item, bid) => { if (!chosen(item, bid)) orig(); });

// ---- staying right ----
every(2, () => {
  if (!win || !wins.length || locked || move) return;
  const s = quiet(() => win.windowScene());
  if (!s || quiet(() => s.activationState()) === -1) { const now = windowScene(); if (now) quiet(() => win.setWindowScene_(now)); }
  if (quiet(() => win.isHidden())) win.setHidden_(false);
  for (const p of wins) push(p);
});
onPrefs(() => safe("handles", () => {
  showCorner();
  for (const m of marks.splice(0)) if (quiet(() => m.v.superview())) { marks.push(m); styleMark(m); }
}));
onSwitch(on => { enabled = !!on; if (!enabled) safe("close", closeAll); safe("corner", showCorner); });
locked = !!quiet(() => cls("SBLockScreenManager").sharedInstance().isUILocked());
after(1, () => safe("corner", () => {
  const front = has(app, "_accessibilityFrontMostApplication") ? quiet(() => app._accessibilityFrontMostApplication()) : null;
  if (front && has(front, "bundleIdentifier")) frontApp = quiet(() => front.bundleIdentifier());
  showCorner();
}));
log("SplitStack: ready");
