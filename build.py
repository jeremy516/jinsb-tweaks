#!/usr/bin/env python3
# Builds repo.json, the file jinsb reads, from source.json and tweaks/<Name>/{package.json,tweak.js}.
import json, os
here = os.path.dirname(os.path.abspath(__file__))
load = lambda *p: json.load(open(os.path.join(here, *p), encoding="utf-8"))
repo = dict(load("source.json"), packages=[])
for name in sorted(os.listdir(os.path.join(here, "tweaks"))):
    pkg = load("tweaks", name, "package.json")
    pkg["script"] = open(os.path.join(here, "tweaks", name, "tweak.js"), encoding="utf-8").read()
    repo["packages"].append(pkg)
with open(os.path.join(here, "repo.json"), "w", encoding="utf-8") as f:
    json.dump(repo, f, ensure_ascii=False, indent=1); f.write("\n")
print("repo.json:", ", ".join(p["name"] + " " + p["version"] for p in repo["packages"]))
