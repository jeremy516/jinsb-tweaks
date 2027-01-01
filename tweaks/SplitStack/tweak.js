// SplitStack: two apps at once, one above the other, with a bar between them to resize and close.
// Original script. How an app is shown inside a window of SpringBoard (its scene, SpringBoard's own
// view for it, keeping it in front, the keyboard) follows MilkyWay as it is built into jinsb. The
// names for the app in front, the recent apps, app icons, going home and the lock state were
// learned from PullOver Pro (c1d3r, Jond_ie).
if (typeof newClass !== "function") throw new Error("SplitStack needs \"Stay without jinsb\" (the gear on the Log tab)");

const BAR = 30, MENU = "com.custom.splitstack.open", TOP = "com.custom.splitstack.top", BOTTOM = "com.custom.splitstack.bottom";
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
const active = () => !!(panes.top || panes.bottom || picking);

let enabled = true, win = null, page = null, host = null, bar = null, grab = null;
let share = null, dragging = false, locked = false, landscape = false;
let frontApp = null;                            // the app that has the whole screen; null on the Home Screen
let picking = null;                             // the half that waits for an app to be chosen
let chooser = null, choices = [], pillWindow = null;
const panes = { top: null, bottom: null };      // { bid, scene, view, vc, handle, manager, hold, size, was, released }
const wanted = new Map(), seen = new Map();     // apps being opened: bid -> half, bid -> scene
const other = half => half === "top" ? "bottom" : "top";
const open = () => [panes.top, panes.bottom].filter(Boolean);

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
function split() {
  if (share === null) { const n = Number(pref("share")); share = (n >= 30 && n <= 70 ? n : 50) / 100; }
  return Math.round(screen()[1] * share);
}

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

// ---- what the app is told: in front, as large as its half, no room kept for the edge it does not touch ----
function tune(m, p) {
  m.setForeground_(true);
  if (has(m, "setDeactivationReasons:")) m.setDeactivationReasons_(0);
  if (has(m, "setOccluded:")) m.setOccluded_(false);
  if (has(m, "setFrame:")) m.setFrame_([0, 0, p.size[0], p.size[1]]);
  if (p.was.insets && has(m, "setSafeAreaInsetsPortrait:")) {
    const i = p.was.insets;
    m.setSafeAreaInsetsPortrait_(p === panes.top ? [i[0], i[1], 0, i[3]] : [0, i[1], i[2], i[3]]);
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
const paneOf = scene => open().find(p => same(p.scene, scene)) || null;

hook("FBScene", "updateSettings:withTransitionContext:completion:", (self, orig, settings, context, done) => {
  if (!wanted.size && !panes.top && !panes.bottom) return orig();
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
  if (front || (!panes.top && !panes.bottom)) return orig();
  const scene = has(self, "hostScene") ? quiet(() => self.hostScene()) : null;
  const id = scene && has(scene, "persistentIdentifier") ? quiet(() => scene.persistentIdentifier()) : scene ? idOf(scene) : null;
  if (open().some(p => !p.released && isFor(id, p.bid))) orig(true); else orig();
});
hook("SBApplication", "_didExitWithContext:", (self, orig) => {
  const bid = quiet(() => self.bundleIdentifier());
  orig();
  for (const half of ["top", "bottom"]) if (panes[half] && panes[half].bid === bid) after(0, () => closeHalf(half, false));
});

// ---- the keyboard (MilkyWay's three steps) ----
function ours(window) { return active() && same(window, win); }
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
    part.setValue_forKey_(page, "_firstResponderTrackingSelectionPath");
    if (fresh) part.sceneDidActivate_(p.scene);
  });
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

// ---- the window, and the bar between the two apps ----
const Bar = newClass("ClaudeSplitStackBar", "UIView", {
  "ss_top:": ["v24@0:8@16", () => safe("close top", () => closeHalf("top", true))],
  "ss_bottom:": ["v24@0:8@16", () => safe("close bottom", () => closeHalf("bottom", true))],
  "ss_pan:": ["v24@0:8@16", (self, orig, g) => safe("drag", () => dragged(g))],
  "ss_home:": ["v24@0:8@16", () => safe("home", endSplit)],
  "ss_pick:": ["v24@0:8@16", (self, orig, sender) => safe("pick", () => picked(choices[Number(sender.tag())]))],
  "ss_cancel:": ["v24@0:8@16", () => safe("cancel", cancelled)],
  "ss_pill:": ["v24@0:8@16", () => safe("pill", () => { if (frontApp && !active()) startSplit(frontApp, true); })],
});
function button(title, action, x, mask, wide) {
  const b = cls("UIButton").buttonWithType_(1);
  b.setFrame_([x, 0, wide || 76, BAR]); b.setAutoresizingMask_(mask);
  b.setTitle_forState_(title, 0); b.setTintColor_(UIColor.whiteColor());
  b.titleLabel().setFont_(cls("UIFont").boldSystemFontOfSize_(13));
  b.addTarget_action_forControlEvents_(bar, action, 64);
  bar.addSubview_(b);
}
function build() {
  if (win) return true;
  const ws = windowScene(), w = screen()[0];
  if (!ws) { log("SplitStack: no window scene"); return false; }
  win = cls("UIWindow").alloc().initWithWindowScene_(ws);
  win.setWindowLevel_(950); win.setBackgroundColor_(UIColor.blackColor()); win.setClipsToBounds_(true);
  page = cls("UIViewController").alloc().init(); host = page.view();
  host.setBackgroundColor_(UIColor.blackColor()); win.setRootViewController_(page);
  bar = Bar.alloc().initWithFrame_([0, 0, w, BAR]);
  bar.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.08, 1));
  grab = cls("UIView").alloc().initWithFrame_([w / 2 - 52, BAR / 2 - 2.5, 48, 5]);
  grab.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.55)); grab.layer().setCornerRadius_(2.5);
  grab.setUserInteractionEnabled_(false); bar.addSubview_(grab);
  button("✕ Top", "ss_top:", 8, 4);
  button("✕ Bottom", "ss_bottom:", w - 84, 1);
  button("Home", "ss_home:", w / 2 + 4, 0, 52);
  bar.addGestureRecognizer_(cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(bar, "ss_pan:"));
  host.addSubview_(bar);
  return true;
}
function place(p, rect) {
  p.size = [rect[2], rect[3]];
  if (p.vc && has(p.vc, "setContentReferenceSize:withContentOrientation:andContainerOrientation:"))
    quiet(() => p.vc.setContentReferenceSize_withContentOrientation_andContainerOrientation_(p.size, 1, 1));
  p.view.setFrame_(rect);
  for (const inner of p.inner) quiet(() => inner.setFrame_([0, 0, rect[2], rect[3]]));
  push(p);
}
function layout() {
  if (!win) return;
  const t = panes.top, b = panes.bottom;
  if (picking && panes[picking]) picking = null;
  if (chooser && !picking) chooser.setHidden_(true);
  if (!active()) { win.setHidden_(true); showPill(); return; }
  const [w, h] = screen(), y = split(), halves = { top: [0, 0, w, y - BAR / 2], bottom: [0, y + BAR / 2, w, h - y - BAR / 2] };
  win.setFrame_([0, 0, w, h]); host.setFrame_([0, 0, w, h]);
  if (t) place(t, halves.top);
  if (b) place(b, halves.bottom);
  if (picking) choose(halves[picking]);
  bar.setFrame_([0, y - BAR / 2, w, BAR]);
  host.bringSubviewToFront_(bar);
  win.setHidden_(locked);
  showPill();
}
function dragged(g) {
  const state = Number(g.state()), h = screen()[1];              // 1 began, 2 changed, 3 ended, 4 cancelled
  const at = g.locationInView_(host)[1] + win.frame()[1];        // where the finger is on the screen
  if (state === 1) dragging = true;
  if (state === 1 || state === 2) { bar.setCenter_([bar.center()[0], at - win.frame()[1]]); return; }
  dragging = false;
  if (state !== 3) { layout(); return; }
  const part = at / h;
  if (part < 0.14 && panes.top) return closeHalf("top", true);
  if (part > 0.86 && panes.bottom) return closeHalf("bottom", true);
  share = Math.min(0.72, Math.max(0.28, part));
  layout();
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
function attach(half, bid, scene) {
  if (!enabled || !build()) return;
  const [w, h] = screen(), y = split(), now = quiet(() => scene.settings());
  const [handle, manager] = handleOf(scene);
  const p = { bid, scene, handle, manager, vc: null, view: null, inner: [], hold: null, released: false,
    size: half === "top" ? [w, y - BAR / 2] : [w, h - y - BAR / 2],
    was: { frame: now && has(now, "frame") ? quiet(() => now.frame()) : null,
           insets: now && has(now, "safeAreaInsetsPortrait") ? quiet(() => now.safeAreaInsetsPortrait()) : null } };
  panes[half] = p;
  push(p);
  p.view = sceneView(p);
  if (!p.view) { panes[half] = null; release(p, true); log("SplitStack: could not show " + bid); picking = half; layout(); return; }
  p.view.setClipsToBounds_(true);
  host.addSubview_(p.view);
  p.hold = hold(bid);
  layout();
  keyboard(p);
  log("SplitStack: " + bid + " on the " + half + (p.vc ? "" : " (layers only)") + (handle ? "" : ", no scene handle"));
}
function openHalf(half, bid) {
  if (!enabled || !bid || wanted.has(bid)) return;
  if (panes[other(half)] && panes[other(half)].bid === bid) {    // it is in the other half: move it over
    if (panes[half]) return log("SplitStack: " + bid + " is already shown");
    panes[half] = panes[other(half)]; panes[other(half)] = null; layout(); return;
  }
  if (panes[half] && panes[half].bid === bid) return;
  if (panes[half]) { const old = panes[half]; panes[half] = null; detach(old, true); }
  wanted.set(bid, half); seen.delete(bid);
  safe("launch", () => app.launchApplicationWithIdentifier_suspended_(bid, true));
  let tries = 0;
  const look = () => {
    if (wanted.get(bid) !== half) return;
    const scene = enabled ? findScene(bid) : null;
    if (scene) { wanted.delete(bid); seen.delete(bid); safe("open", () => attach(half, bid, scene)); return; }
    if (!enabled || ++tries > 30) { wanted.delete(bid); log("SplitStack: no scene found for " + bid); if (enabled && !panes[half]) picking = half; layout(); return; }
    after(0.3, look);
  };
  after(0.3, look);
}
function detach(p, background) {
  listed(p, false);
  if (p.hold) quiet(() => p.hold.invalidate());
  release(p, background);
  if (p.view) quiet(() => p.view.removeFromSuperview());
  if (p.vc && has(p.vc, "invalidate")) quiet(() => p.vc.invalidate());
}
// byUser: the user closed this half; the app in the other half then takes the whole screen, if set so
function closeHalf(half, byUser) {
  const p = panes[half], rest = panes[other(half)];
  if (!p) return;
  panes[half] = null;
  detach(p, true);
  if (byUser && rest && pref("promote") !== false) return fullScreen(other(half));
  picking = rest ? half : null;                 // the app that is left waits for a new neighbour
  share = null;
  layout();
}
function fullScreen(half) {                     // the split ends, and this app takes the whole screen
  const p = panes[half];
  panes[half] = null;
  closeAll();
  if (!p) return;
  detach(p, false);
  safe("full screen", () => app.launchApplicationWithIdentifier_suspended_(p.bid, false));
}
function closeAll() {
  wanted.clear(); seen.clear(); picking = null; share = null;
  for (const half of ["top", "bottom"]) if (panes[half]) { const p = panes[half]; panes[half] = null; detach(p, true); }
  layout();
}
const endSplit = closeAll;                      // the Home button on the bar
function cancelled() {                          // the chooser's Cancel: the app that is open goes back to the whole screen
  const half = panes.top ? "top" : panes.bottom ? "bottom" : null;
  if (half && wanted.size === 0) fullScreen(half); else closeAll();
}

// ---- starting, and choosing the second app ----
function goHome() {
  if (has(app, "_simulateHomeButtonPressWithCompletion:")) app._simulateHomeButtonPressWithCompletion_(null);
  else if (has(app, "_simulateHomeButtonPress")) app._simulateHomeButtonPress();
  else log("SplitStack: cannot go to the Home Screen");
}
function startSplit(bid, inFront) {             // bid goes on top, and the bottom half asks for the second app
  if (!enabled || locked || !build()) return;
  closeAll();
  picking = "bottom";
  if (!inFront) { openHalf("top", bid); layout(); return; }
  wanted.set(bid, "top");                       // (nothing else is opened meanwhile)
  layout();
  safe("home", goHome);                         // an app that has the whole screen cannot be shown in a half as well
  after(0.7, () => { if (wanted.get(bid) !== "top") return; wanted.delete(bid); safe("open", () => openHalf("top", bid)); });
}
function picked(bid) {
  const half = picking;
  if (!half || !bid) return;
  picking = null;
  layout();
  openHalf(half, bid);
}
function recentApps(most) {
  const out = [], skip = [frontApp, ...open().map(p => p.bid), ...wanted.keys()];
  const all = quiet(() => cls("SBMainSwitcherControllerCoordinator").sharedInstance().recentAppLayouts());
  for (const layoutOf of items(all)) {
    const first = items(quiet(() => layoutOf.allItems()))[0];
    const bid = first && has(first, "bundleIdentifier") ? quiet(() => first.bundleIdentifier()) : null;
    if (bid && !skip.includes(bid) && !out.includes(bid)) out.push(String(bid));
    if (out.length >= most) break;
  }
  return out;
}
function choose(rect) {
  const [x, y, w, h] = rect, head = picking === "top" ? Math.max(0, Number(pref("pillY")) || 56) : 0;
  if (!chooser) { chooser = cls("UIView").alloc().initWithFrame_(rect); chooser.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.11, 1)); chooser.setClipsToBounds_(true); host.addSubview_(chooser); }
  chooser.setFrame_(rect); chooser.setHidden_(false);
  const cell = w / 4, row = 96, most = Math.min(16, 4 * Math.max(1, Math.floor((h - head - 58) / row)));
  const apps = recentApps(most), key = apps.join(",") + "|" + rect.join(",");
  if (chooser.accessibilityIdentifier() === key) return;
  chooser.setAccessibilityIdentifier_(key);
  for (const old of items(quiet(() => chooser.subviews()))) old.removeFromSuperview();
  choices = apps;
  const label = (text, frame, size, alpha) => {
    const l = cls("UILabel").alloc().initWithFrame_(frame);
    l.setText_(text); l.setTextAlignment_(1); l.setTextColor_(UIColor.colorWithWhite_alpha_(1, alpha));
    l.setFont_(cls("UIFont").systemFontOfSize_(size)); l.setNumberOfLines_(2); chooser.addSubview_(l);
  };
  label(apps.length ? "Choose the second app" : "No recent apps. Open the app you want once, then try again.", [16, head + 8, w - 32, 40], 15, 0.8);
  const cancel = cls("UIButton").buttonWithType_(1);
  cancel.setFrame_([w - 84, head + 8, 76, 40]); cancel.setTitle_forState_("Cancel", 0); cancel.setTintColor_(UIColor.whiteColor());
  cancel.addTarget_action_forControlEvents_(bar, "ss_cancel:", 64); chooser.addSubview_(cancel);
  const scale = Number(device.scale) || 3, controller = quiet(() => cls("SBApplicationController").sharedInstance());
  apps.forEach((bid, i) => {
    const cx = cell * (i % 4) + cell / 2, top = head + 56 + row * Math.floor(i / 4);
    const b = cls("UIButton").buttonWithType_(0);
    b.setFrame_([cx - 30, top, 60, 60]); b.setTag_(i);
    const picture = quiet(() => cls("UIImage")._applicationIconImageForBundleIdentifier_format_scale_(bid, 2, scale));
    if (picture) b.setImage_forState_(picture, 0); else { b.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.2)); b.layer().setCornerRadius_(14); }
    b.addTarget_action_forControlEvents_(bar, "ss_pick:", 64); chooser.addSubview_(b);
    const found = controller ? quiet(() => controller.applicationWithBundleIdentifier_(bid)) : null;
    label(String((found && has(found, "displayName") && quiet(() => found.displayName())) || bid), [cx - cell / 2 + 2, top + 62, cell - 4, 18], 11, 0.85);
  });
}

// ---- the pill at the top of an app, as on the iPad ----
function showPill() {
  const want = enabled && !locked && !landscape && !!frontApp && !active() && pref("pill") !== false;
  if (!pillWindow) {
    if (!want || !build()) return;
    const ws = windowScene();
    if (!ws) return;
    pillWindow = cls("UIWindow").alloc().initWithWindowScene_(ws);
    pillWindow.setWindowLevel_(949); pillWindow.setBackgroundColor_(UIColor.clearColor());
    const b = cls("UIButton").buttonWithType_(0);
    b.setFrame_([8, 4, 44, 16]); b.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0, 0.45)); b.layer().setCornerRadius_(8);
    b.setTitle_forState_("•••", 0); b.titleLabel().setFont_(cls("UIFont").boldSystemFontOfSize_(13));
    b.addTarget_action_forControlEvents_(bar, "ss_pill:", 64);
    pillWindow.addSubview_(b);
  }
  if (want) pillWindow.setFrame_([screen()[0] / 2 - 30, Math.max(0, Number(pref("pillY")) || 56), 60, 24]);
  if (quiet(() => pillWindow.isHidden()) !== !want) pillWindow.setHidden_(!want);
}
hook("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  frontApp = has(display, "bundleIdentifier") ? quiet(() => display.bundleIdentifier()) : null;
  // An app was opened for real while the split is up (from a notification, say): the split makes way.
  if (frontApp && active() && !wanted.has(frontApp)) safe("make way", () => {
    for (const half of ["top", "bottom"]) if (panes[half] && panes[half].bid === frontApp) { const p = panes[half]; panes[half] = null; detach(p, false); }
    closeAll();
  });
  safe("pill", showPill);
});
hook("SBLockStateAggregator", "_updateLockState", (self, orig) => {
  orig();
  locked = Number(quiet(() => self.lockState())) !== 0;
  if (win && active()) win.setHidden_(locked);
  safe("pill", showPill);
});
hook("SBWallpaperController", "activeInterfaceOrientationDidChangeToOrientation:willAnimateWithDuration:fromOrientation:", (self, orig, to) => {
  orig();
  landscape = Number(to) >= 3;
  safe("pill", showPill);
});

// ---- hold an icon: Open in Split View ----
hook("SBIconView", "applicationShortcutItems", (self, orig) => {
  const list = orig(), Item = cls("SBSApplicationShortcutItem");
  if (!enabled || !Item) return list;
  const bid = has(self, "applicationBundleIdentifierForShortcuts") ? quiet(() => self.applicationBundleIdentifierForShortcuts()) : null;
  if (!bid) return list;
  const out = Array.isArray(list) ? list.slice() : [];
  for (const [type, title] of [[MENU, "Open in Split View"]]) {
    const item = Item.alloc().init();
    item.setLocalizedTitle_(title); item.setBundleIdentifierToLaunch_(String(bid)); item.setType_(type);
    out.push(item);
  }
  return out;
});
function chosen(item, bid) {
  const type = item ? quiet(() => item.type()) : null;
  if (type !== MENU && type !== TOP && type !== BOTTOM) return false;
  const target = bid || quiet(() => item.bundleIdentifierToLaunch());
  if (target) after(0.35, () => safe("open", () => startSplit(String(target), false)));   // once the menu is gone
  return true;
}
hook("SBHIconViewApplicationShortcutsContextMenuProvider", "shouldActivateApplicationShortcutItem:atIndex:forIconView:",
  (self, orig, item) => chosen(item, null) ? false : orig());
hook("+SBHIconViewApplicationShortcutsContextMenuProvider", "activateShortcut:withBundleIdentifier:forIconView:",
  (self, orig, item, bid) => { if (!chosen(item, bid)) orig(); });

// ---- staying right ----
every(2, () => {
  if (!win || !active() || locked || dragging) return;
  const s = quiet(() => win.windowScene());
  if (!s || quiet(() => s.activationState()) === -1) { const now = windowScene(); if (now) quiet(() => win.setWindowScene_(now)); }
  if (quiet(() => win.isHidden())) win.setHidden_(false);
  for (const p of open()) push(p);
});
onPrefs(() => { share = null; if (!dragging) safe("layout", layout); safe("pill", showPill); });
onSwitch(on => { enabled = !!on; if (!enabled) safe("close", closeAll); safe("pill", showPill); });
locked = !!quiet(() => cls("SBLockScreenManager").sharedInstance().isUILocked());
after(1, () => safe("pill", () => {
  const front = has(app, "_accessibilityFrontMostApplication") ? quiet(() => app._accessibilityFrontMostApplication()) : null;
  if (front && has(front, "bundleIdentifier")) frontApp = quiet(() => front.bundleIdentifier());
  showPill();
}));
log("SplitStack: ready");
