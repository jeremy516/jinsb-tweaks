// SplitStack: two apps at once, one above the other, with a bar between them to resize and close.
// Original script. How an app is shown inside a window of SpringBoard (its scene, SpringBoard's own
// view for it, keeping it in front, the keyboard) follows MilkyWay as it is built into jinsb.
if (typeof newClass !== "function") throw new Error("SplitStack needs \"Stay without jinsb\" (the gear on the Log tab)");

const BAR = 28, TOP = "com.custom.splitstack.top", BOTTOM = "com.custom.splitstack.bottom";
const app = cls("UIApplication").sharedApplication(), UIColor = cls("UIColor");
const quiet = fn => { try { return fn(); } catch (e) { return null; } };
const safe = (what, fn) => { try { return fn(); } catch (e) { log("SplitStack: " + what + " failed: " + e); return null; } };
const has = (o, sel) => !!quiet(() => o && o.respondsToSelector_(sel));
const same = (a, b) => !!a && !!b && !!quiet(() => a.isEqual_(b));
const items = x => Array.isArray(x) ? x : (x && has(x, "allObjects") ? quiet(() => x.allObjects()) || [] : []);

let enabled = true, win = null, page = null, host = null, bar = null, grab = null;
let share = null, dragging = false, hiddenForLock = false;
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
    if (s) return s;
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
function ours(window) { return (panes.top || panes.bottom) && same(window, win); }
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
});
function button(title, action, x, mask) {
  const b = cls("UIButton").buttonWithType_(1);
  b.setFrame_([x, 0, 76, BAR]); b.setAutoresizingMask_(mask);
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
  win.setWindowLevel_(950); win.setBackgroundColor_(UIColor.clearColor()); win.setClipsToBounds_(true);
  page = cls("UIViewController").alloc().init(); host = page.view();
  host.setBackgroundColor_(UIColor.clearColor()); win.setRootViewController_(page);
  bar = Bar.alloc().initWithFrame_([0, 0, w, BAR]);
  bar.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.08, 1));
  grab = cls("UIView").alloc().initWithFrame_([w / 2 - 24, BAR / 2 - 2.5, 48, 5]);
  grab.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.55)); grab.layer().setCornerRadius_(2.5);
  grab.setUserInteractionEnabled_(false); bar.addSubview_(grab);
  button("✕ Top", "ss_top:", 8, 4);
  button("✕ Bottom", "ss_bottom:", w - 84, 1);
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
  if (!t && !b) { win.setHidden_(true); return; }
  const [w, h] = screen(), y = split(), from = t ? 0 : y - BAR / 2, to = b ? h : y + BAR / 2;
  win.setFrame_([0, from, w, to - from]); host.setFrame_([0, 0, w, to - from]);
  if (t) place(t, [0, 0, w, y - BAR / 2]);
  if (b) place(b, [0, y + BAR / 2 - from, w, h - y - BAR / 2]);
  bar.setFrame_([0, y - BAR / 2 - from, w, BAR]);
  host.bringSubviewToFront_(bar);
  if (!hiddenForLock) win.setHidden_(false);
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
  if (!p.view) { panes[half] = null; release(p, true); log("SplitStack: could not show " + bid); layout(); return; }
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
  if (panes[half]) closeHalf(half, false);
  wanted.set(bid, half); seen.delete(bid);
  safe("launch", () => app.launchApplicationWithIdentifier_suspended_(bid, true));
  let tries = 0;
  const look = () => {
    if (wanted.get(bid) !== half) return;
    const scene = enabled ? findScene(bid) : null;
    if (scene) { wanted.delete(bid); seen.delete(bid); safe("open", () => attach(half, bid, scene)); return; }
    if (!enabled || ++tries > 30) { wanted.delete(bid); log("SplitStack: no scene found for " + bid); return; }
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
  if (byUser && rest && pref("promote") !== false) {
    panes[other(half)] = null;
    detach(rest, false);
    safe("full screen", () => app.launchApplicationWithIdentifier_suspended_(rest.bid, false));
  }
  share = null;
  layout();
}
function closeAll() {
  wanted.clear(); seen.clear();
  for (const half of ["top", "bottom"]) if (panes[half]) { const p = panes[half]; panes[half] = null; detach(p, true); }
  layout();
}

// ---- hold an icon: Split: top, Split: bottom ----
hook("SBIconView", "applicationShortcutItems", (self, orig) => {
  const list = orig(), Item = cls("SBSApplicationShortcutItem");
  if (!enabled || !Item) return list;
  const bid = has(self, "applicationBundleIdentifierForShortcuts") ? quiet(() => self.applicationBundleIdentifierForShortcuts()) : null;
  if (!bid) return list;
  const out = Array.isArray(list) ? list.slice() : [];
  for (const [type, title] of [[TOP, "Split: top"], [BOTTOM, "Split: bottom"]]) {
    const item = Item.alloc().init();
    item.setLocalizedTitle_(title); item.setBundleIdentifierToLaunch_(String(bid)); item.setType_(type);
    out.push(item);
  }
  return out;
});
function chosen(item, bid) {
  const type = item ? quiet(() => item.type()) : null;
  if (type !== TOP && type !== BOTTOM) return false;
  const target = bid || quiet(() => item.bundleIdentifierToLaunch());
  if (target) after(0.35, () => safe("open", () => openHalf(type === TOP ? "top" : "bottom", String(target))));   // once the menu is gone
  return true;
}
hook("SBHIconViewApplicationShortcutsContextMenuProvider", "shouldActivateApplicationShortcutItem:atIndex:forIconView:",
  (self, orig, item) => chosen(item, null) ? false : orig());
hook("+SBHIconViewApplicationShortcutsContextMenuProvider", "activateShortcut:withBundleIdentifier:forIconView:",
  (self, orig, item, bid) => { if (!chosen(item, bid)) orig(); });

// ---- staying right ----
every(2, () => {
  if (!win || (!panes.top && !panes.bottom)) return;
  const locked = has(app, "isLocked") && !!quiet(() => app.isLocked());
  if (locked !== hiddenForLock) { hiddenForLock = locked; win.setHidden_(locked); }
  if (locked || dragging) return;
  const s = quiet(() => win.windowScene());
  if (!s || quiet(() => s.activationState()) === -1) { const now = windowScene(); if (now) quiet(() => win.setWindowScene_(now)); }
  if (quiet(() => win.isHidden())) win.setHidden_(false);
  for (const p of open()) push(p);
});
onPrefs(() => { share = null; if (!dragging) safe("layout", layout); });
onSwitch(on => { enabled = !!on; if (!enabled) safe("close", closeAll); });
log("SplitStack: ready");
