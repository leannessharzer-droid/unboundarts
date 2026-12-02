"""Packs PixelLab character downloads into one sheet per character plus one manifest the game reads.

Usage: python3 tools/pack_sprites.py <folder with one unpacked zip per character> <out folder>
Each character folder holds Idle/rotations/<direction>.png and Idle/animations/<name>/<direction>/frame_NNN.png.
The sheet is a plain grid: one row per animation and direction, one cell per frame. Nothing is resized.
"""
import json, os, sys
from PIL import Image

DIRS = ["south", "west", "north", "east"]  # the game's facing order: 0 down, 1 left, 2 up, 3 right

def pack(name, src, out):
    base = os.path.join(src, "Idle")
    rows = []  # (key, [images])
    for d in DIRS:
        p = os.path.join(base, "rotations", d + ".png")
        if os.path.exists(p):
            rows.append((f"stand.{d}", [Image.open(p).convert("RGBA")]))
    anim_root = os.path.join(base, "animations")
    if os.path.isdir(anim_root):
        for anim in sorted(os.listdir(anim_root)):
            for d in DIRS:
                folder = os.path.join(anim_root, anim, d)
                if not os.path.isdir(folder):
                    continue
                frames = [Image.open(os.path.join(folder, f)).convert("RGBA") for f in sorted(os.listdir(folder)) if f.endswith(".png")]
                if frames:
                    rows.append((f"{anim}.{d}", frames))
    w, h = rows[0][1][0].size
    cols = max(len(frames) for _, frames in rows)
    sheet = Image.new("RGBA", (w * cols, h * len(rows)), (0, 0, 0, 0))
    anims = {}
    for r, (key, frames) in enumerate(rows):
        for c, im in enumerate(frames):
            assert im.size == (w, h), f"{name} {key} frame {c} is {im.size}, expected {(w, h)}"
            sheet.paste(im, (c * w, r * h))
        anims[key] = {"row": r, "frames": len(frames)}
    south = rows[0][1][0]
    box = south.getbbox()
    sheet.save(os.path.join(out, name + ".png"))
    return {"w": w, "h": h, "cols": cols, "foot": box[3], "top": box[1], "anims": anims}

def main():
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    manifest = {}
    for name in sorted(os.listdir(src)):
        if os.path.isdir(os.path.join(src, name, "Idle")):
            manifest[name] = pack(name, os.path.join(src, name), out)
    with open(os.path.join(out, "sprites.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    for k, v in manifest.items():
        print(k, v["w"], "x", v["h"], "foot", v["foot"], "rows", len(v["anims"]), list(v["anims"].keys()))

main()
