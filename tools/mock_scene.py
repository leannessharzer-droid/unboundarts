"""Lays world art over the real map, with the real people, and saves a picture. Used for the Proof 2 look test.

The game itself still draws the world with plain shapes. This tool answers one question cheaply, before any of the
art is wired into the game: do the ground, the buildings, the things and the people look like one world?

It reads the same map file the game reads (src/content/alderreach/world.json) and the same character sheets.
Ground is laid with corner based Wang tiles on a grid shifted half a tile, so every edge between two kinds of ground
gets a drawn transition.

Usage: python3 tools/mock_scene.py <scene.json> <out.png>
A scene file names the art folder, the camera centre, what ground each map letter is, where things stand and who is in it.
"""
import colorsys, hashlib, json, os, sys
from PIL import Image, ImageDraw

T = 32
VIEW_W, VIEW_H, ZOOM = 640, 360, 2
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FACING = ["south", "west", "north", "east"]


def rnd(*parts):
    """A steady number from 0 to 1 for a place on the map, so the same scene always comes out the same."""
    h = hashlib.md5("|".join(str(p) for p in parts).encode()).digest()
    return int.from_bytes(h[:4], "big") / 2**32


def grade_greens(im, g):
    """Shift every green in a picture the same way. The ground tiles came out a brighter, yellower green than the
    grass painted under the trees, the oven and the mill, so the ground is brought to meet them."""
    im = im.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, gr, b, a = px[x, y]
            h, sat, v = colorsys.rgb_to_hsv(r / 255, gr / 255, b / 255)
            if g["from"] < h < g["to"] and sat > 0.2:
                r2, g2, b2 = colorsys.hsv_to_rgb(h + g["hue"], min(1, sat * g["sat"]), min(1, v * g["val"]))
                px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return im


class Tileset:
    def __init__(self, folder, name, grade=None):
        self.sheet = Image.open(os.path.join(folder, name + ".png")).convert("RGBA")
        if grade:
            self.sheet = grade_greens(self.sheet, grade)
        meta = json.load(open(os.path.join(folder, name + ".json")))
        self.tiles = {}
        for t in meta["tileset_data"]["tiles"]:
            c, b = t["corners"], t["bounding_box"]
            key = tuple(c[k] == "lower" for k in ("NW", "NE", "SW", "SE"))
            self.tiles[key] = self.sheet.crop((b["x"], b["y"], b["x"] + b["width"], b["y"] + b["height"]))

    def tile(self, key, i, j):
        im = self.tiles[key]
        if all(key) or not any(key):
            # a tile of one kind of ground can be mirrored without showing a seam, which hides the repeat
            if rnd("fx", i, j) > 0.5:
                im = im.transpose(Image.FLIP_LEFT_RIGHT)
            if rnd("fy", i, j) > 0.5:
                im = im.transpose(Image.FLIP_TOP_BOTTOM)
        return im


def main():
    scene = json.load(open(sys.argv[1]))
    art = os.path.join(REPO, scene["art"])
    world = json.load(open(os.path.join(REPO, "src/content/alderreach/world.json")))
    zone = next(z for z in world["zones"] if z["id"] == scene["zone"])
    rows = zone["rows"]
    W, H = len(rows[0]), len(rows)
    ground_of = scene["ground"]  # map letter -> name of a kind of ground, or "grass"
    order = scene["order"]  # kinds of ground from lowest to highest; a higher one wins where two meet
    sets = {name: Tileset(art, f, scene.get("grade")) for name, f in scene["tilesets"].items()}
    grass = sets[order[0]]

    def cell(c, r):
        if c < 0 or r < 0 or c >= W or r >= H:
            return "grass"
        return ground_of.get(rows[r][c], "grass")

    img = Image.new("RGBA", (W * T, H * T), (20, 17, 15, 255))
    # ---- ground, on a grid shifted half a tile: each tile sits where four map cells meet
    for j in range(H + 1):
        for i in range(W + 1):
            corners = [cell(i - 1, j - 1), cell(i, j - 1), cell(i - 1, j), cell(i, j)]
            kinds = [k for k in order if k in corners]
            if not kinds:
                tile = grass.tile((False, False, False, False), i, j)
            else:
                top = kinds[-1]
                # where two kinds of made ground meet, the higher one simply covers: no strip of grass between them
                key = tuple(c != "grass" for c in corners) if len(kinds) > 1 else tuple(c == top for c in corners)
                tile = sets[top].tile(key, i, j)
            img.paste(tile, (int((i - 0.5) * T), int((j - 0.5) * T)))

    # ---- everything standing on it, back to front
    items = []  # (sort y, image, left, top)

    def stand(im, x, y, sort=None):
        items.append((y if sort is None else sort, im, int(round(x - im.width / 2)), int(round(y - im.height))))

    pics = {}

    def pic(name):
        if name not in pics:
            pics[name] = Image.open(os.path.join(art, name + ".png")).convert("RGBA")
        return pics[name]

    for letter, spec in scene.get("scatter", {}).items():
        for r in range(H):
            for c in range(W):
                if rows[r][c] != letter:
                    continue
                names = spec["art"]
                im = pic(names[int(rnd("tree", c, r) * len(names)) % len(names)])
                if rnd("flip", c, r) > 0.5:
                    im = im.transpose(Image.FLIP_LEFT_RIGHT)
                jx, jy = (rnd("jx", c, r) - 0.5) * spec.get("jitter", 0), (rnd("jy", c, r) - 0.5) * spec.get("jitter", 0)
                stand(im, (c + 0.5) * T + jx, (r + 1) * T + spec.get("drop", 0) + jy)

    for flat in scene.get("flat", []):
        im = pic(flat["art"])
        img.alpha_composite(im, (int(flat["at"][0] * T + (T - im.width) / 2), int(flat["at"][1] * T + (T - im.height) / 2)))

    for th in scene.get("things", []):
        im = pic(th["art"])
        stand(im, th["at"][0] * T, th["at"][1] * T, th.get("sort", th["at"][1]) * T if "sort" in th else None)

    sheets = json.load(open(os.path.join(REPO, "src/assets/sprites/sprites.json")))
    shade = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(shade)
    for who in scene.get("people", []):
        info = sheets[who["sheet"]]
        sheet = Image.open(os.path.join(REPO, "src/assets/sprites", who["sheet"] + ".png")).convert("RGBA")
        a = info["anims"].get(f"{who.get('anim', 'stand')}.{FACING[who.get('facing', 0)]}") or info["anims"]["stand.south"]
        fr = who.get("frame", 0) % a["frames"]
        frame = sheet.crop((fr * info["w"], a["row"] * info["h"], (fr + 1) * info["w"], (a["row"] + 1) * info["h"]))
        x, y = who["at"][0] * T, who["at"][1] * T
        # the game puts a soft shadow under everyone
        draw.ellipse((x - 11, y - 5, x + 11, y + 3), fill=(0, 0, 0, 56))
        items.append((y, frame, int(round(x - info["w"] / 2)), int(round(y - info["foot"]))))

    img.alpha_composite(shade)
    for _, im, left, top in sorted(items, key=lambda it: it[0]):
        img.alpha_composite(im, (left, top)) if 0 <= left and 0 <= top and left + im.width <= img.width and top + im.height <= img.height else paste_clipped(img, im, left, top)

    # ---- the camera: the same 640 by 360 window the game shows, doubled
    cx, cy = scene["camera"][0] * T, scene["camera"][1] * T
    cx = min(max(cx, VIEW_W / 2), W * T - VIEW_W / 2)
    cy = min(max(cy, VIEW_H / 2), H * T - VIEW_H / 2)
    view = img.crop((int(cx - VIEW_W / 2), int(cy - VIEW_H / 2), int(cx + VIEW_W / 2), int(cy + VIEW_H / 2)))
    view = view.resize((VIEW_W * ZOOM, VIEW_H * ZOOM), Image.NEAREST).convert("RGB")
    view.save(sys.argv[2])
    print("saved", sys.argv[2], view.size)


def paste_clipped(img, im, left, top):
    """Composite a picture that hangs over the edge of the map."""
    x0, y0 = max(0, left), max(0, top)
    x1, y1 = min(img.width, left + im.width), min(img.height, top + im.height)
    if x1 <= x0 or y1 <= y0:
        return
    img.alpha_composite(im.crop((x0 - left, y0 - top, x1 - left, y1 - top)), (x0, y0))


main()
