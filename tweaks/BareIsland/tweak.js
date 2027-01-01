// BareIsland: the Dynamic Island without the black that iOS paints around the camera while the island is empty. When
// the island grows to show something, its views are given back, so it works as usual.
// Original script. The names of the island's views were learned from NoIsland (ZYN), which hides the island for good.
const PILL = ["SBSystemApertureContainerView", "SBSystemApertureView", "_SBSystemApertureGainMapView"];
const CURTAIN = ["_SBSystemApertureMagiciansCurtainView", "SBSystemApertureMagiciansCurtainView"];
const quiet = fn => { try { return fn(); } catch (e) { return null; } };
const safe = (what, fn) => { try { return fn(); } catch (e) { log("BareIsland: " + what + " failed: " + e); return null; } };

let enabled = true, bare = false, told = false, found = [], looked = 0;

function gather() {                             // the island's views, looked up anew every few seconds
  found = [];
  for (const name of [...PILL, ...CURTAIN]) if (cls(name)) for (const v of quiet(() => views(name)) || []) found.push({ v, name, pill: PILL.includes(name) });
  looked = Date.now();
  if (!told && found.length) {
    told = true;
    log("BareIsland: " + found.map(f => f.name.replace("SBSystemAperture", "") + " " + (quiet(() => f.v.frame()) || []).map(Math.round).join(",")).join("; "));
  }
}
// Empty: no view of the pill is wider than an empty island, or taller.
function empty() {
  const most = Number(pref("idleWidth")), wide = most >= 100 && most <= 180 ? most : 134;
  for (const f of found) {
    if (f.name !== PILL[0]) continue;
    const r = quiet(() => f.v.frame());
    if (r && (r[2] > wide || r[3] > 46)) return false;
  }
  return true;
}
const WINDOWS = ["SBSystemApertureWindow", "SBSystemApertureCurtainWindow"];
const idOf = v => { const m = /0x[0-9a-f]+/i.exec(String(quiet(() => v.description()) || v)); return m ? m[0] : null; };
const kept = new Map();                         // every view made bare, with what it was before
let toldTree = false;
function bareOne(v) {
  const id = idOf(v); if (!id) return;
  if (!kept.has(id)) kept.set(id, { v, alpha: quiet(() => v.alpha()), hidden: !!quiet(() => v.isHidden()) });
  quiet(() => v.setAlpha_(0)); quiet(() => v.layer().setOpacity_(0)); quiet(() => v.setHidden_(true));
}
function walk(v, depth, fn) {
  if (!v || depth > 7) return;
  fn(v, depth);
  for (const c of quiet(() => v.subviews()) || []) walk(c, depth + 1, fn);
}
function roots() {                              // the island's views, and all that its windows hold (not the windows)
  const out = found.map(f => f.v);
  for (const name of WINDOWS) if (cls(name)) for (const w of quiet(() => views(name)) || []) for (const c of quiet(() => w.subviews()) || []) out.push(c);
  return out;
}
function set(hide) {
  bare = hide;
  if (hide) {
    const names = [];
    for (const r of roots()) walk(r, 0, (v, d) => { if (!toldTree) names.push(d + ":" + String(quiet(() => v.class()))); bareOne(v); });
    if (!toldTree) { toldTree = true; log("BareIsland: made bare " + kept.size + " views: " + names.slice(0, 40).join(" ")); }
    return;
  }
  for (const k of kept.values()) {
    quiet(() => k.v.setHidden_(k.hidden)); quiet(() => k.v.layer().setOpacity_(k.alpha === null ? 1 : k.alpha)); quiet(() => k.v.setAlpha_(k.alpha === null ? 1 : k.alpha));
  }
  kept.clear();
}
// iOS sets these views' opacity itself now and then: while the island is bare, it stays at nothing.
for (const name of [...PILL, ...CURTAIN]) if (cls(name)) hook(name, "setAlpha:", (self, orig, alpha) => { if (enabled && bare) orig(0); else orig(); });
for (const name of [...PILL, ...CURTAIN]) if (cls(name)) hook(name, "setHidden:", (self, orig, hidden) => { if (enabled && bare) orig(true); else orig(); });

function check() {
  if (!enabled) return;
  if (Date.now() - looked > 3000 || !found.length) gather();
  const want = !!pref("always") || empty();
  if (want !== bare || want) set(want);         // (again while bare: a view made since then is not bare yet)
}
every(0.25, () => safe("check", check));
onPrefs(() => safe("settings", check));
onSwitch(on => { enabled = !!on; if (!enabled) safe("restore", () => set(false)); else safe("check", check); });
safe("start", () => { gather(); check(); });
log("BareIsland: ready" + (found.length ? "" : " (no island views found yet)"));
