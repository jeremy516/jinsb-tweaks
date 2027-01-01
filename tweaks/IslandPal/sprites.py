#!/usr/bin/env python3
# Draws IslandPal's cat (original pixel art, 16 x 11, looking left) and prints it as the SPRITES line of tweak.js:
# for each coat, each pose as a PNG in base64. Run it and paste the line over the old one after changing the art.
import base64, json, struct, zlib

STAND = [
 ".k....k.........",
 "kpk..kpk......kk",
 "kooooook.....kok",
 "koeooeok.....kok",
 "koeooeok....kok.",
 "kowpwwokkkkkkok.",
 ".kwwwwoooooooook",
 "..kkkooooooooook",
 "....kowwwwwwook.",
 "....kokok.kokok.",
 "....kkkkk.kkkkk.",
]
WALK = STAND[:1] + [
 "kpk..kpk........",
 "kooooook......kk",
 "koeooeok.....kok",
] + STAND[4:9] + [
 "...kok.kkkk.kok.",
 "...kkk......kkk.",
]
shut = lambda rows: [r.replace("koeooeok", "kooooook", 1) if i == 3 else r for i, r in enumerate(rows)]
LOAF = ["................"] + STAND[:9] + ["....kkkkkkkkkkk."]
POSES = {"stand": STAND, "walk": WALK, "blink": shut(STAND), "loaf": LOAF, "sleep": shut(LOAF)}
COATS = {   # o body, w belly and muzzle, k outline, e eyes, p ears and nose
 "Orange cat": {"o": "f2a24b", "w": "fff4e0", "k": "3a2a22", "e": "2b2b33", "p": "f58ea0"},
 "Grey cat":   {"o": "9aa0ab", "w": "eef0f4", "k": "2e3038", "e": "22242a", "p": "f3a0ae"},
 "Black cat":  {"o": "3c3c48", "w": "5c5c6a", "k": "17171c", "e": "ffd84a", "p": "e98a9c"},
 "White cat":  {"o": "f7f5f0", "w": "ffffff", "k": "5a5560", "e": "3b6fb5", "p": "f7a3b2"},
}

def png(rows, coat):
    raw = b""
    for row in rows:
        raw += b"\0" + b"".join(bytes.fromhex(coat[c]) + b"\xff" if c != "." else b"\0\0\0\0" for c in row)
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    head = struct.pack(">IIBBBBB", len(rows[0]), len(rows), 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")

for name, rows in POSES.items():
    assert len(rows) == 11 and all(len(r) == 16 for r in rows), name
out = {coat: {pose: base64.b64encode(png(rows, colours)).decode() for pose, rows in POSES.items()} for coat, colours in COATS.items()}
if __name__ == "__main__":
    print("const SPRITES = " + json.dumps(out, separators=(",", ":")) + ";")
