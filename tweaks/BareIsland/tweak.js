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
function set(hide) {
  bare = hide;
  for (const f of found) quiet(() => f.v.setAlpha_(hide ? 0 : 1));
}
// iOS sets these views' opacity itself now and then: while the island is bare, it stays at nothing.
for (const name of [...PILL, ...CURTAIN]) if (cls(name)) hook(name, "setAlpha:", (self, orig, alpha) => { if (enabled && bare) orig(0); else orig(); });

function check() {
  if (!enabled) return;
  if (Date.now() - looked > 3000 || !found.length) gather();
  const want = !!pref("always") || empty();
  if (want !== bare || want) set(want);         // (again while bare: a view made since then is not bare yet)
}
every(0.25, () => safe("check", check));
onPrefs(() => safe("settings", check));
onSwitch(on => { enabled = !!on; if (!enabled) safe("restore", () => { gather(); set(false); }); else safe("check", check); });
safe("start", () => { gather(); check(); });
log("BareIsland: ready" + (found.length ? "" : " (no island views found yet)"));
