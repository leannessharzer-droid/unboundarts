"""Bakes the world art into what the game loads.

Source art lives in art/world: ground sets and single pictures from PixelLab, exactly as they came. The game never
reads those. This tool reads them, makes every change the game needs and writes three files to src/assets/world:

  ground.png   every ground set, one block of sixteen tiles each, laid out by corner so the game needs no lookup
  things.png   every standing or lying thing, trimmed and packed
  world.json   where each thing sits in things.png, where its foot point is, and how its moving pictures run

What it changes on the way:
  - the grass of the ground sets is brought to the green of the things that stand on it (see docs/PROOF_2_ART.md)
  - a dry mill race is made from the path set
  - the waterwheel is cut off the mill, cleaned and turned into frames, so it can really turn
  - changed looks are made from the one picture each thing has: the oven cold or shut, the crate with no lantern,
    the mill door standing open, and so on
  - small things on walls are drawn here, pixel by pixel, in colours taken from the art around them

Usage: python3 tools/bake_art.py            (run it after any change to art/world)
"""
import colorsys, hashlib, json, math, os, random
import numpy as np
from PIL import Image, ImageDraw

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(REPO, "art", "world")
OUT = os.path.join(REPO, "src", "assets", "world")
T = 32
GRADE = {"from": 0.13, "to": 0.45, "hue": 0.065, "sat": 0.92, "val": 0.82}


def load(name):
    return Image.open(os.path.join(SRC, name + ".png")).convert("RGBA")


def hsv(p):
    return colorsys.rgb_to_hsv(p[0] / 255, p[1] / 255, p[2] / 255)


def rgb(h, s, v, a=255):
    r, g, b = colorsys.hsv_to_rgb(h % 1, max(0, min(1, s)), max(0, min(1, v)))
    return (round(r * 255), round(g * 255), round(b * 255), a)


def is_green(p):
    h, s, _ = hsv(p)
    return GRADE["from"] < h < GRADE["to"] and s > 0.2


def remap(im, fn):
    """A copy with every visible pixel passed through fn(pixel) -> pixel."""
    im = im.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            p = px[x, y]
            if p[3]:
                px[x, y] = fn(p)
    return im


def grade_greens(im):
    def fn(p):
        if not is_green(p):
            return p
        h, s, v = hsv(p)
        return rgb(h + GRADE["hue"], s * GRADE["sat"], v * GRADE["val"], p[3])
    return remap(im, fn)


def shade(im, sat=1.0, val=1.0, only=None):
    def fn(p):
        if only and not only(p):
            return p
        h, s, v = hsv(p)
        return rgb(h, s * sat, v * val, p[3])
    return remap(im, fn)


# ------------------------------------------------------------------------------------------------ ground
def ground_block(name, fix=None):
    """One ground set as a 128 by 128 block. Tile m sits at column m % 4, row m // 4, where m has a bit for each corner
    that is this ground: north west 1, north east 2, south west 4, south east 8."""
    sheet = load(name)
    meta = json.load(open(os.path.join(SRC, name + ".json")))
    block = Image.new("RGBA", (4 * T, 4 * T), (0, 0, 0, 0))
    seen = set()
    for t in meta["tileset_data"]["tiles"]:
        c, b = t["corners"], t["bounding_box"]
        m = sum(bit for bit, k in ((1, "NW"), (2, "NE"), (4, "SW"), (8, "SE")) if c[k] == "lower")
        seen.add(m)
        block.paste(sheet.crop((b["x"], b["y"], b["x"] + T, b["y"] + T)), ((m % 4) * T, (m // 4) * T))
    assert seen == set(range(16)), f"{name} is missing tiles: {sorted(set(range(16)) - seen)}"
    return fix(block) if fix else block


def bake_ground():
    brown = lambda p: not is_green(p)
    sets = {
        "path": ground_block("ground_path", grade_greens),
        "yard": ground_block("ground_yard", grade_greens),
        "water": ground_block("ground_water", grade_greens),
        # a mill race with no water in it yet: the path, gone grey and damp
        "ditch": ground_block("ground_path", lambda b: shade(grade_greens(b), sat=0.4, val=0.52, only=brown)),
        "floor": ground_block("ground_floor"),
        "earth": ground_block("ground_earth"),
    }
    sheet = Image.new("RGBA", (4 * T, 4 * T * len(sets)), (0, 0, 0, 0))
    for i, im in enumerate(sets.values()):
        sheet.paste(im, (0, i * 4 * T))
    sheet.save(os.path.join(OUT, "ground.png"))
    return list(sets.keys())


# ------------------------------------------------------------------------------------------------ things
class Things:
    def __init__(self):
        self.frames = {}  # name -> (image, foot x, foot y) measured on the untrimmed picture
        self.anims = {}

    def add(self, name, im, foot=None):
        """foot is the point of the picture that stands on the map spot. Default: the middle of the bottom edge."""
        fx, fy = foot if foot else (im.width / 2, im.height)
        box = im.getbbox()
        assert box, f"{name} is empty"
        self.frames[name] = (im.crop(box), fx - box[0], fy - box[1])

    def anim(self, name, frames, fps, foot=None):
        for i, im in enumerate(frames):
            self.add(f"{name}#{i}", im, foot)
        self.anims[name] = {"frames": len(frames), "fps": fps}

    def pack(self):
        """Shelf packing, tallest first. Good enough for a few dozen pictures."""
        order = sorted(self.frames.items(), key=lambda kv: (-kv[1][0].height, kv[0]))
        W = 1024
        x = y = shelf = 0
        placed = {}
        for name, (im, fx, fy) in order:
            if x + im.width + 1 > W:
                x, y, shelf = 0, y + shelf + 1, 0
            placed[name] = (x, y)
            x += im.width + 1
            shelf = max(shelf, im.height)
        H = y + shelf
        sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        table = {}
        for name, (im, fx, fy) in self.frames.items():
            px, py = placed[name]
            sheet.paste(im, (px, py))
            table[name] = [px, py, im.width, im.height, round(fx, 2), round(fy, 2)]
        sheet.save(os.path.join(OUT, "things.png"))
        return table, (W, H)


def erase(im, box):
    ImageDraw.Draw(im).rectangle((box[0], box[1], box[2] - 1, box[3] - 1), fill=(0, 0, 0, 0))


def darkest(im, n=1):
    """The outline colour of a picture: its darkest common colour."""
    cols = sorted((c for c in im.getcolors(100000) if c[1][3] == 255), key=lambda c: sum(c[1][:3]))
    return cols[0][1]


# ---- the mill and its wheel
HUB = (219, 121)  # the middle of the wheel on the mill picture


def bake_mill(th):
    mill = load("mill")
    px = mill.load()
    grass = px[270, 196]
    # the wheel and the legs that held it are cut away. The boards of the wheel pit and the grass stay.
    for y in range(82, 190):
        for x in range(209, mill.width):
            p = px[x, y]
            if not p[3]:
                continue
            if y < 164:
                px[x, y] = (0, 0, 0, 0)
            elif x >= 241 and not is_green(p):
                px[x, y] = grass if y >= 181 else (0, 0, 0, 0)
    # foot point: the middle of the doorstep, at the foot of the wall
    th.add("mill", mill, (126, 192))

    # the door standing open: a dark way in, the two leaves swung back against the frame
    door = Image.new("RGBA", mill.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(door)
    ink = (17, 13, 12, 255)
    for y in range(124, 176):
        u = (y - 124) / 51
        v = 0.07 + 0.10 * u * u
        d.line((108, y, 144, y), fill=rgb(0.07, 0.45, v))
    d.rectangle((108, 170, 144, 175), fill=(58, 42, 31, 255))  # the floor inside, catching the daylight
    d.rectangle((112, 172, 140, 173), fill=(74, 54, 39, 255))
    for x0 in (108, 141):  # leaves, seen edge on
        d.rectangle((x0, 124, x0 + 3, 175), fill=(92, 66, 47, 255))
        d.line((x0 + (3 if x0 == 108 else 0), 124, x0 + (3 if x0 == 108 else 0), 175), fill=ink)
        d.line((x0 + (1 if x0 == 108 else 2), 128, x0 + (1 if x0 == 108 else 2), 171), fill=(118, 86, 60, 255))
    th.add("mill_door@open", door, (126, 192))


def draw_wheel(turn_deg):
    """The waterwheel, drawn fresh for each frame in the colours of the mill it hangs on. A turned picture of a wheel
    goes ragged at this size. A drawn one stays clean, and the light stays where the sun is while the wood goes round."""
    S, c, R = 88, 43.5, 41
    ink, wood, light, dark, deep = (10, 8, 6, 255), (113, 86, 66, 255), (156, 129, 103, 255), (66, 52, 43, 255), (48, 40, 35, 255)
    iron, iron_light, iron_dark = (54, 60, 62, 255), (104, 112, 114, 255), (38, 45, 48, 255)
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    disc = lambda r, fill: d.ellipse((c - r, c - r, c + r, c + r), fill=fill)
    at = lambda r, deg: (c + r * math.cos(math.radians(deg)), c + r * math.sin(math.radians(deg)))
    # the rim: lit from the upper left, in shade at the lower right, whatever the wheel is doing
    disc(R, ink)
    disc(R - 1, wood)
    d.pieslice((c - R + 1, c - R + 1, c + R - 1, c + R - 1), 170, 300, fill=light)
    d.pieslice((c - R + 1, c - R + 1, c + R - 1, c + R - 1), -10, 120, fill=dark)
    disc(R - 3, wood)
    d.pieslice((c - R + 3, c - R + 3, c + R - 3, c + R - 3), 10, 100, fill=dark)
    disc(R - 8, ink)
    # the boards the rim is made of: sixteen joints that go round with it
    for k in range(16):
        d.line((*at(R - 8, turn_deg + k * 22.5), *at(R - 1, turn_deg + k * 22.5)), fill=ink, width=1)
    hole = Image.new("L", (S, S), 0)
    ImageDraw.Draw(hole).ellipse((c - R + 9, c - R + 9, c + R - 9, c + R - 9), fill=255)
    im.paste((0, 0, 0, 0), (0, 0), hole)
    # eight spokes
    for k in range(8):
        a = turn_deg + 11.25 + k * 45
        d.line((*at(4, a), *at(R - 8, a)), fill=ink, width=5)
    for k in range(8):
        a = turn_deg + 11.25 + k * 45
        d.line((*at(4, a), *at(R - 8, a)), fill=wood, width=3)
        ox, oy = math.cos(math.radians(a + 90)), math.sin(math.radians(a + 90))
        side = 1 if (ox + oy) > 0 else -1  # the edge of the spoke that faces away from the light
        p0, p1 = at(6, a), at(R - 9, a)
        d.line((p0[0] + ox * side, p0[1] + oy * side, p1[0] + ox * side, p1[1] + oy * side), fill=dark, width=1)
    # the hub does not show its turning
    disc(8, ink)
    disc(7, iron_dark)
    disc(5.5, iron)
    d.pieslice((c - 5.5, c - 5.5, c + 5.5, c + 5.5), 180, 290, fill=iron_light)
    disc(3.5, iron)
    disc(2, ink)
    d.point((c - 0.5, c - 0.5), fill=iron_light)
    return im


def bake_wheel(th):
    n = 12  # the wheel looks the same every eighth of a turn, so twelve frames of that eighth make the whole turn
    foot = (44, 44)  # a wheel stands on its hub
    frames = [draw_wheel(i * 45 / n) for i in range(n)]
    th.add("wheel", frames[0], foot)
    th.anim("wheel@turning", frames, 10, foot)


# ---- rooms: a back wall seen from the front, and the tops of the other three walls
def room(floor_w, floor_h, wall, wall_top, wall_edge, doorway=None):
    """Everything of a room that is not its floor, as one picture. The floor itself is laid by the game from a ground
    set, whose edge wanders a little. The wall tops here lie over that edge and make it straight.
    wall is the back wall, already drawn, as wide as the floor plus both side walls. doorway is (first, last) in pixels
    along the bottom wall. The foot point of the picture is the top left corner of the floor."""
    M, lap, band = 14, 4, 13  # side wall width, how far wall tops lap onto the floor, depth of the bottom wall
    W, H = floor_w + 2 * M, wall.height + floor_h + band + (20 if doorway else 0)
    assert wall.width == W, (wall.width, W)
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    y0, y1 = wall.height, wall.height + floor_h  # the floor runs from y0 to y1
    # side walls
    for x0, x1, inner in ((0, M + lap, M + lap), (W - M - lap, W, W - M - lap - 1)):
        d.rectangle((x0, y0, x1 - 1, y1 + band - 1), fill=wall_top)
        d.line((inner if inner > M else inner, y0, inner if inner > M else inner, y1 - lap), fill=INK)
        hi = inner - 1 if inner > M else inner + 1
        d.line((hi, y0, hi, y1 - lap), fill=wall_edge)
    # the wall nearest the eye
    d.rectangle((0, y1 - lap, W - 1, y1 + band - 1), fill=wall_top)
    d.line((M + lap, y1 - lap, W - M - lap - 1, y1 - lap), fill=INK)
    d.line((M + lap, y1 - lap + 1, W - M - lap - 1, y1 - lap + 1), fill=wall_edge)
    d.rectangle((0, y1 + band - 2, W - 1, y1 + band - 1), fill=INK)
    if doorway:
        a, b = M + doorway[0], M + doorway[1]
        d.rectangle((a, y1 - lap, b - 1, H - 1), fill=(0, 0, 0, 0))
        for x in (a - 3, b):  # door posts
            d.rectangle((x, y1 - lap - 2, x + 2, y1 + band - 1), fill=INK)
            d.rectangle((x + 1, y1 - lap - 1, x + 1, y1 + band - 2), fill=wall_edge)
        # daylight on the doorstep, strongest at the door
        for i in range(20):
            alpha = int(18 + 70 * (i / 19) ** 1.5)
            d.line((a + 2, y1 + band + i - 1, b - 3, y1 + band + i - 1), fill=(255, 236, 190, alpha))
    im.alpha_composite(wall, (0, 0))
    # the foot of the back wall laps over the top edge of the floor, the same way the other walls do
    d.rectangle((M + lap + 1, y0, W - M - lap - 2, y0 + lap - 1), fill=wall_top)
    d.line((M + lap + 1, y0 + lap, W - M - lap - 2, y0 + lap), fill=INK)
    return im, (M, wall.height)


def bake_rooms(th):
    strip = load("stonewall")
    strip = strip.crop(strip.getbbox())  # 258 by 27: three courses of stone
    wood, wood_dark, wood_light = (104, 74, 52, 255), (72, 50, 38, 255), (134, 98, 66, 255)

    def stone(width, rows, tint, mortar):
        im = Image.new("RGBA", (width, rows * strip.height), mortar)
        for r in range(rows):
            piece = strip if r % 2 == 0 else strip.transpose(Image.FLIP_LEFT_RIGHT)
            x = -((r * 37) % 60)
            while x < width:
                im.alpha_composite(remap(piece, tint), (max(0, x), r * strip.height), (max(0, -x), 0))
                x += strip.width
        return im

    def timber_wall(FW, tint, mortar, posts, window_at):
        """A back wall of stone with a beam along the top, posts and a window with daylight in it."""
        W, H = FW + 28, 2 * T
        wall = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        st = stone(W - 8, 2, tint, mortar)
        wall.paste(st, (4, H - st.height))
        d = ImageDraw.Draw(wall)
        d.rectangle((4, H - 3, W - 5, H - 1), fill=(46, 34, 30, 255))  # where the wall meets the floor
        d.rectangle((0, 1, W - 1, 10), fill=INK)  # the beam
        d.rectangle((1, 2, W - 2, 9), fill=wood)
        d.line((1, 2, W - 2, 2), fill=wood_light)
        d.line((1, 9, W - 2, 9), fill=wood_dark)
        for x0 in posts(W):
            d.rectangle((x0, 10, x0 + 7, H - 1), fill=INK)
            d.rectangle((x0 + 1, 10, x0 + 6, H - 2), fill=wood)
            d.line((x0 + 1, 10, x0 + 1, H - 2), fill=wood_light)
            d.line((x0 + 6, 10, x0 + 6, H - 2), fill=wood_dark)
        win = load("lodge").crop((47, 90, 89, 127))  # the Waylodge's own window
        px = win.load()
        for y in range(6, 31):
            for x in (0, 1, 40, 41):
                px[x, y] = (0, 0, 0, 0)
        for x in range(42):  # the stone under the sill
            px[x, 36] = (0, 0, 0, 0)
        win = remap(win, lambda p: rgb(0.13, 0.28, 0.94) if (0.5 < hsv(p)[0] < 0.72 and hsv(p)[1] > 0.12) else p)
        wall.alpha_composite(win, (window_at, 17))
        return wall

    # ---- inside the mill: pale stone gone warm indoors
    FW, FH = 8 * T, 5 * T
    warm = lambda p: rgb(hsv(p)[0] * 0.3 + 0.07 * 0.7, min(1, hsv(p)[1] + 0.10), hsv(p)[2] * 0.80, p[3])
    wall = timber_wall(FW, warm, (62, 52, 46, 255), lambda W: (0, W // 2 - 4, W - 8), T * 2 - 6)
    im, foot = room(FW, FH, wall, (34, 27, 25, 255), (78, 62, 52, 255), doorway=(3 * T, 5 * T))
    th.add("room_mill", im, foot)

    # ---- the Waylodge workroom: the same stone, limewashed and lit by a lamp
    LW, LH = 6 * T, 4 * T
    lime = lambda p: rgb(0.09, max(0, hsv(p)[1] * 0.45 + 0.04), min(1, hsv(p)[2] * 0.92 + 0.06), p[3])
    lwall = timber_wall(LW, lime, (120, 108, 92, 255), lambda W: (0, W - 8), LW - 52)
    im, foot = room(LW, LH, lwall, (38, 30, 26, 255), (92, 74, 58, 255), doorway=(2 * T, 4 * T))
    th.add("room_lodge", im, foot)

    # ---- the cellar: one low course of dark stone, and earth walls
    cs = load("wall_cellar")
    cs = cs.crop(cs.getbbox())
    good = cs.crop((0, 0, 96, cs.height))  # the generator let the right half fade to nothing
    W2, H2 = FW + 28, good.height + 4
    cw = Image.new("RGBA", (W2, H2), (14, 11, 14, 255))
    x, flip = 0, False
    while x < W2:
        cw.paste(good.transpose(Image.FLIP_LEFT_RIGHT) if flip else good, (x, 4))
        x += good.width
        flip = not flip
    im, foot = room(FW, FH, cw, (20, 16, 20, 255), (52, 44, 54, 255))
    th.add("room_cellar", im, foot)


# ---- small things, drawn here
def pixels(rows, key):
    """A picture from rows of letters. Each letter is a colour in key. A dot is nothing."""
    im = Image.new("RGBA", (len(rows[0]), len(rows)), (0, 0, 0, 0))
    px = im.load()
    for y, row in enumerate(rows):
        assert len(row) == len(rows[0]), f"row {y} is {len(row)} wide"
        for x, ch in enumerate(row):
            if ch != ".":
                px[x, y] = key[ch]
    return im


INK = (22, 17, 16, 255)


def bake_small(th):
    # a gap at the foot of a wall, about one loaf wide
    key = {"k": INK, "d": (10, 8, 8, 255), "s": (88, 82, 76, 255), "l": (128, 121, 110, 255), "m": (52, 47, 44, 255)}
    gap = pixels([
        "......kkkkkkkk......",
        "....kkddddddddkk....",
        "...kddddddddddddk...",
        "..kddddddddddddddk..",
        ".kkddddddddddddddkk.",
        ".kddddddddddddddddk.",
        ".kddddddddddddddddk.",
        "kkddddddddddddddddkk",
        "kmddddddddddddddddmk",
        "kmmddddddddddddddmmk",
        ".slk..........kls...",
        ".ks...kl.......sk...",
    ], key)
    th.add("gap", gap, (10, 10))
    # a loaf left on the floor
    key = {"k": INK, "b": (150, 100, 52, 255), "c": (196, 146, 82, 255), "h": (226, 186, 120, 255), "s": (112, 72, 40, 255)}
    bread = pixels([
        "...kkkkkkk...",
        ".kkchhchhckk.",
        "kcchscchsccbk",
        "kbccsccsccbbk",
        "kbbbbbbbbbbsk",
        ".kksssssskk..",
        "...kkkkkk....",
    ], key)
    th.add("bread", bread, (6.5, 6))
    # scratches in stone, and the same once the lantern has made letters of them
    key = {"s": (70, 64, 60, 255), "v": (178, 132, 255, 255), "w": (226, 204, 255, 255)}
    th.add("mark", pixels([
        "..s......s...s....",
        ".s..ss..s...s..s..",
        "s......s...s..s...",
        "...s.......s......",
        "..s...ss..s...ss..",
        ".s........s.......",
        "....s...s.....s...",
    ], key), (9, 14))
    th.add("mark@read", pixels([
        "vwv.vv.wvv.vwv.vv.",
        "..................",
        "vv.vwv.vv.vvw.vvv.",
        "..................",
        "wvv.vv.vwv.vv.vw..",
        "..................",
        "..vv.wv.vvv.vw....",
    ], key), (9, 14))
    # a stretch of cellar wall that is far too clean, and what the lantern finds written on it
    key = {"c": (96, 92, 104, 110), "v": (178, 132, 255, 255), "w": (226, 204, 255, 255)}
    th.add("bare", pixels([
        "cccccccccccccccccccccc",
        "c....................c",
        "c....................c",
        "c....................c",
        "c....................c",
        "c....................c",
        "c....................c",
        "c....................c",
        "c....................c",
        "c....................c",
        "c....................c",
        "cccccccccccccccccccccc",
    ], key), (11, 22))
    th.add("bare@read", pixels([
        "cccccccccccccccccccccc",
        "c....................c",
        "c.wvv.vvw.vv.vwv.vv..c",
        "c....................c",
        "c.vv.vwv.vvv.vv.wv...c",
        "c....................c",
        "c.vwv.vv.wv.vvv.vv...c",
        "c....................c",
        "c.vv.vvw.vv.vw.......c",
        "c....................c",
        "c........wvvw........c",
        "cccccccccccccccccccccc",
    ], key), (11, 22))
    # the sluice lever on its plate: hanging loose, then standing up
    key = {"k": INK, "w": (96, 68, 48, 255), "x": (70, 50, 38, 255), "i": (104, 108, 112, 255), "j": (62, 66, 72, 255), "r": (150, 74, 46, 255),
           "b": (188, 160, 92, 255), "y": (226, 204, 140, 255)}
    plate = [
        "kkkkkkkkkkkkkkkkkk",
        "kwwwwwwwwwwwwwwwwk",
        "kwxwwwwwwwwwwwwxwk",
        "kwwwwwwwwwwwwwwwwk",
        "kwwwwwwwwwwwwwwwwk",
        "kwwwwwwwwwwwwwwwwk",
        "kwwwwwwwkkwwwwwwwk",
        "kwwwwwwkbbkwwwwwwk",
        "kwwwwwwkbbkwwwwwwk",
        "kwwwwwwwkkwwwwwwwk",
        "kwwwwwwwwwwwwwwwwk",
        "kwwwwwwwwwwwwwwwwk",
        "kwxwwwwwwwwwwwwxwk",
        "kxxxxxxxxxxxxxxxxk",
        "kkkkkkkkkkkkkkkkkk",
    ]
    base = pixels(plate, key)

    def lever(tip, colour, knob):
        im = Image.new("RGBA", (26, 26), (0, 0, 0, 0))
        im.alpha_composite(base, (4, 8))
        d = ImageDraw.Draw(im)
        pv = (12.5, 15.5)
        d.line((pv[0], pv[1], tip[0], tip[1]), fill=INK, width=4)
        d.line((pv[0], pv[1], tip[0], tip[1]), fill=colour, width=2)
        d.ellipse((tip[0] - 3, tip[1] - 3, tip[0] + 3, tip[1] + 3), fill=INK)
        d.ellipse((tip[0] - 2, tip[1] - 2, tip[0] + 2, tip[1] + 2), fill=knob)
        d.rectangle((11, 14, 14, 17), fill=INK)
        d.rectangle((12, 15, 13, 16), fill=key["b"])
        return im

    th.add("lever", lever((5, 22), key["r"], (120, 60, 40, 255)), (13, 24))
    th.add("lever@mended", lever((20, 4), key["i"], key["y"]), (13, 24))


# ---- changed looks made from the one picture a thing has
IRON, IRON_LIGHT, IRON_DARK = (72, 76, 84, 255), (112, 118, 126, 255), (46, 50, 58, 255)


def bake_variants(th):
    # ---- the oven: lit as it was drawn, cold with its door hanging off, and shut
    oven = load("oven")
    th.add("oven@lit", oven)
    flame = lambda p: (hsv(p)[0] < 0.2 or hsv(p)[0] > 0.95) and hsv(p)[1] > 0.22 and hsv(p)[2] > 0.35
    box = (14, 30, 33, 48)  # the mouth of the oven
    cold = oven.copy()
    px = cold.load()
    mouth = set()
    for y in range(box[1], box[3]):
        for x in range(box[0], box[2]):
            p = px[x, y]
            if p[3] and not (0.55 < hsv(p)[0] < 0.85 and hsv(p)[2] > 0.28):  # everything in the arch that is not stone
                mouth.add((x, y))
                if flame(p):
                    px[x, y] = rgb(0.06, 0.25, 0.09 + hsv(p)[2] * 0.10)
    broken = cold.copy()
    d = ImageDraw.Draw(broken)
    d.polygon([(7, 40), (15, 38), (17, 51), (9, 53)], fill=INK)  # the door, off its hinge and leaning on the stones
    d.polygon([(8, 41), (14, 39), (16, 50), (10, 52)], fill=IRON)
    d.line((9, 42, 13, 41), fill=IRON_LIGHT)
    d.point((14, 40), fill=(170, 80, 50, 255))  # the hinge pin that went
    th.add("oven", broken)
    shut = cold.copy()
    px = shut.load()
    for (x, y) in mouth:
        edge = any((x + dx, y + dy) not in mouth for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        px[x, y] = INK if edge else (IRON_LIGHT if (x + y) % 7 == 0 and y < 38 else IRON)
    ys = [y for _, y in mouth]
    xs = [x for x, _ in mouth]
    mx, my = (min(xs) + max(xs)) // 2, (min(ys) + max(ys)) // 2
    for x in range(min(xs) + 2, max(xs) - 1):
        if (x, my - 4) in mouth:
            px[x, my - 4] = IRON_DARK  # a strap across the door
    px[mx, my + 1] = px[mx + 1, my + 1] = (188, 160, 92, 255)  # the latch
    px[mx, my + 2] = px[mx + 1, my + 2] = INK
    th.add("oven@mended", shut)

    # ---- the crate: with the lantern on it, and bare
    crate = load("crate")
    th.add("crate@lantern", crate)
    bare = crate.copy()
    px = bare.load()
    common = lambda box: max((c for c in crate.crop(box).getcolors(1000) if c[1][3] == 255 and sum(c[1][:3]) > 200), key=lambda c: c[0])[1]
    left, right = common((3, 21, 9, 25)), common((23, 21, 29, 25))
    for y in range(0, 27):
        for x in range(9, 24):
            if y >= 22:
                px[x, y] = px[8, y] if x < 16 else px[24, y]  # the front of the lid, carried across from either side
                continue
            edge = 21 - (14 - abs(x - 16)) * 5 / 14  # the back edges of the lid run up to a corner in the middle
            px[x, y] = (0, 0, 0, 0) if y < round(edge) else INK if y == round(edge) else (left if x < 16 else right)
    th.add("crate", bare)

    # ---- the scrap heap: with its cog, and picked over
    scrap = load("scrap")
    th.add("scrap", scrap)
    picked = scrap.copy()
    px = picked.load()
    for y in range(picked.height):
        for x in range(picked.width):
            p = px[x, y]
            if not p[3]:
                continue
            h, sat, v = hsv(p)
            if y < 13:
                px[x, y] = (0, 0, 0, 0)  # the top of the heap went with the parts
            elif 0.09 < h < 0.18 and sat > 0.5 and v > 0.6:
                px[x, y] = (58, 40, 34, 255)  # no brass left in it
    for x in range(picked.width):  # a new dark edge where the top was
        if px[x, 13][3]:
            px[x, 13] = INK
    th.add("scrap@taken", picked)

    # ---- the sack: tied, and open with the grain gone from the top of it
    sack = load("sack")
    th.add("sack", sack)
    opened = sack.copy()
    erase(opened, (0, 0, 32, 10))
    d = ImageDraw.Draw(opened)
    d.ellipse((8, 8, 23, 15), fill=INK)
    d.ellipse((9, 9, 22, 14), fill=(60, 42, 30, 255))
    d.ellipse((11, 11, 20, 14), fill=(196, 160, 88, 255))
    d.point([(13, 12), (17, 12), (15, 13)], fill=(232, 204, 132, 255))
    th.add("sack@taken", opened)

    # ---- the two benches: Hesper's, and the one in the mill, which is the same make turned round
    bench = load("bench")
    th.add("bench", bench)
    violet, pale = (178, 132, 255, 255), (226, 204, 255, 255)
    read = bench.copy()
    px = read.load()
    for y in (6, 8, 10):  # her ledger, with what the lantern found in it
        for x in range(32, 37):
            px[x, y] = pale if (x + y) % 4 == 0 else violet
    th.add("bench@read", read)
    mine = bench.transpose(Image.FLIP_LEFT_RIGHT)
    th.add("mybench", mine)
    used = mine.copy()
    d = ImageDraw.Draw(used)
    d.rectangle((8, 9, 9, 12), fill=INK)  # a lens stand, left out where it was used
    d.ellipse((5, 2, 12, 9), fill=INK)
    d.ellipse((6, 3, 11, 8), fill=violet)
    d.point([(7, 4), (8, 4), (7, 5)], fill=pale)
    th.add("mybench@used", used)


def bake_plain(th):
    for name in ("tree", "tree2", "pump", "millstone", "barrels", "ladder", "chime", "sign", "stillbench", "shelf"):
        th.add(name, load(name))
    th.add("lodge", load("lodge"), (137, 149))  # foot point: the middle of its doorstep
    for name in ("drain", "hatch"):
        im = load(name)
        th.add(name, im, (im.width / 2, im.height / 2))  # flat things sit on the middle of their tile
    ho = load("hatch_open")
    th.add("hatch@open", ho, (ho.width / 2, ho.height / 2))


def sources_hash():
    """One fingerprint for everything the bake depends on: this tool and every picture and table in art/world.
    The tests work out the same fingerprint and fail if the baked art was made from anything else."""
    h = hashlib.sha256()
    names = sorted(n for n in os.listdir(SRC) if n.endswith((".png", ".json")))
    for path in [os.path.abspath(__file__)] + [os.path.join(SRC, n) for n in names]:
        h.update(os.path.basename(path).encode() + b"\0")
        h.update(open(path, "rb").read())
    return h.hexdigest()


def bake_m0(th):
    # greywort: the generator drew it a little too green for its name, so its leaves are greyed
    gw = remap(load("greywort"), lambda p: rgb(hsv(p)[0] + 0.03, hsv(p)[1] * 0.55, hsv(p)[2] * 1.05, p[3]) if is_green(p) and p[1] > p[0] else p)
    th.add("greywort", gw, (16, 29))
    picked = gw.copy()
    px = picked.load()
    for y in range(picked.height):
        for x in range(picked.width):
            p = px[x, y]
            if p[3] and y < 25 and is_green(p):
                px[x, y] = (0, 0, 0, 0)  # only stubs and the earth are left
    d = ImageDraw.Draw(picked)
    for x in (12, 15, 18, 21):
        d.line((x, 21, x, 23), fill=(96, 112, 84, 255))
    th.add("greywort@taken", picked, (16, 29))

    # the recipe card, pinned to the wall
    key = {"k": INK, "p": (232, 222, 196, 255), "s": (206, 194, 164, 255), "w": (96, 70, 52, 255), "r": (168, 60, 48, 255)}
    th.add("card", pixels([
        "..kkkkkkkkkkkk..",
        "..kpppprpppppk..",
        "..kpwwwwwwwppk..",
        "..kppppppppppk..",
        "..kpwwwwpwwwpk..",
        "..kpwwwpwwwwpk..",
        "..kpwwwwwwpppk..",
        "..kppppppppppk..",
        "..kpwwwwwwwwpk..",
        "..kprrrrrpppsk..",
        "..kpppppppppsk..",
        "..kkkkkkkkkkkk..",
    ], key), (8, 14))

    # Odile's tin of spare pins, up on a beam in the mill, and the same tin opened and empty
    key = {"k": INK, "t": (122, 128, 124, 255), "h": (168, 174, 166, 255), "d": (84, 88, 86, 255), "o": (176, 118, 64, 255), "b": (102, 74, 52, 255), "r": (150, 64, 52, 255)}
    th.add("tin", pixels([
        "...kkkkkkkk...",
        "..khhhhhhhhk..",
        "..kkkkkkkkkk..",
        "..kthtttottk..",
        "..ktttotttdk..",
        "..ktttttttdk..",
        "..kkkkkkkkkk..",
        "kkkkkkkkkkkkkk",
        "kbbbbbbbbbbbbk",
        "kkkkkkkkkkkkkk",
    ], key), (7, 10))
    th.add("tin@taken", pixels([
        ".kkkk.........",
        "khhhhk........",
        ".kkkkkkkkkkk..",
        "..kddddddddk..",
        "..ktttttrrdk..",
        "..ktttttttdk..",
        "..kkkkkkkkkk..",
        "kkkkkkkkkkkkkk",
        "kbbbbbbbbbbbbk",
        "kkkkkkkkkkkkkk",
    ], key), (7, 10))

    # the Waylodge door standing open, on the picture of the Waylodge
    lodge = load("lodge")
    door = Image.new("RGBA", lodge.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(door)
    for y in range(101, 150):
        u = (y - 101) / 48
        d.line((120, y, 153, y), fill=rgb(0.08, 0.5, 0.12 + 0.14 * u * u))
    d.rectangle((120, 145, 153, 149), fill=(92, 72, 52, 255))  # lamplight on the floor inside
    d.rectangle((150, 101, 154, 149), fill=(92, 66, 47, 255))  # the door, swung back
    d.line((150, 101, 150, 149), fill=INK)
    d.rectangle((118, 147, 124, 149), fill=(150, 84, 60, 255))  # the brick that props it
    th.add("lodge_door@open", door, (137, 149))


def bake_m1(th):
    """M1, Thornwick Wood: the glowcaps, the bramble and the hedge stump, and the stump as each graft changes it."""
    for name in ("glowcap", "bramble", "hearth"):
        th.add(name, load(name))
    stump = load("hedgestump")
    th.add("hedgestump", stump)

    def edges(im, top_frac):
        """Opaque pixels with clear air above them, in the top part of the picture: the tips and tops of stems."""
        px = im.load()
        out = []
        for y in range(1, int(im.height * top_frac)):
            for x in range(im.width):
                if px[x, y][3] > 0 and px[x, y - 1][3] == 0:
                    out.append((x, y))
        return out

    def glow(im):
        im = im.copy()
        px = im.load()
        for (x, y) in edges(im, 0.7):
            px[x, y] = (168, 228, 255, 255)
            if y + 1 < im.height and px[x, y + 1][3]:
                px[x, y + 1] = (96, 170, 226, 255)
        return im

    def thorns(im):
        im = im.copy()
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if a and y < im.height * 0.75 and max(r, g, b) - min(r, g, b) < 40:
                    px[x, y] = (min(255, r // 2 + 70), g // 3 + 20, b // 3 + 28, a)  # grey stems go the red of bramble canes
        rnd = random.Random("thorns")
        for (x, y) in edges(im, 0.75):
            for dx in (-1, 1):
                if 0 <= x + dx < im.width and px[x + dx, y][3] == 0 and rnd.random() < 0.45:
                    px[x + dx, y] = (226, 206, 190, 255)
        return im

    th.add("hedgestump@glow", glow(stump))
    th.add("hedgestump@thorn", thorns(stump))
    th.add("hedgestump@both", glow(thorns(stump)))


def bake_m15(th):
    """M1.5, the Seedvault and the common field: the vault props, the burrow and the plot as it is sown, grows and is reaped."""
    for name in ("seedcabinet", "stall"):
        th.add(name, load(name))
    press = load("seedpress")
    th.add("seedpress", press)
    mended = press.copy()
    px = mended.load()
    for y in range(mended.height):
        for x in range(mended.width):
            r, g, b, a = px[x, y]
            if a and r > 150 and g > 100:  # the pale wood and brass catch the light once it turns again
                px[x, y] = (min(255, r + 18), min(255, g + 14), b, a)
    th.add("seedpress@mended", mended)

    # the burrow: a dark mouth in the earth with rungs going down, drawn here so it sits flat on any ground
    w, h = 44, 28
    bur = Image.new("RGBA", (w, h))
    bp = bur.load()
    cx, cy = w / 2, h / 2
    for y in range(h):
        for x in range(w):
            d = ((x + 0.5 - cx) / (w / 2)) ** 2 + ((y + 0.5 - cy) / (h / 2)) ** 2
            if d <= 1:
                bp[x, y] = (92, 66, 44, 255) if d > 0.62 else (24, 18, 16, 255)
                if 0.62 < d <= 0.72:
                    bp[x, y] = (62, 44, 30, 255)
    for ry in (9, 14, 19):  # wooden rungs
        for x in range(int(cx) - 5, int(cx) + 6):
            bp[x, ry] = (150, 112, 70, 255)
            bp[x, ry + 1] = (98, 70, 44, 255)
    for x in (int(cx) - 6, int(cx) + 6):
        for y in range(7, 23):
            if bp[x, y][3]:
                bp[x, y] = (120, 88, 56, 255)
    th.add("burrow", bur)

    plot = load("plot")
    th.add("plot", plot)
    # the bed of soil inside the fence: dark brown pixels
    pp = plot.load()
    soil = [(x, y) for y in range(plot.height) for x in range(plot.width) if pp[x, y][3] and pp[x, y][0] < 110 and pp[x, y][0] > pp[x, y][2] and pp[x, y][1] < 90]
    rnd = random.Random("field")

    def sown():
        im = plot.copy()
        q = im.load()
        for (x, y) in soil:
            if (x * 3 + y * 5) % 11 == 0:
                q[x, y] = (214, 176, 72, 255)
        return im

    def grown(height, ripe):
        im = plot.copy()
        q = im.load()
        stems = [(x, y) for (x, y) in soil if (x + y * 2) % 3 == 0 and rnd.random() < 0.7]
        stems.sort(key=lambda p: p[1])
        for (x, y) in stems:
            for k in range(height):
                yy = y - k
                if yy < 0:
                    break
                top = k >= height - 2
                q[x, yy] = (236, 196, 86, 255) if (top and ripe) else (196, 160, 70, 255) if ripe else (120, 168, 72, 255)
        return im

    th.add("plot@sown", sown())
    th.add("plot@grown", grown(7, True))
    th.add("plot@reaped", grown(2, True))

    chime = load("chime") if os.path.exists(os.path.join(SRC, "chime.png")) else None
    if chime is not None:
        th.add("chime@tuned", outline(chime, (150, 230, 170, 255)))


def outline(im, colour):
    """A one pixel ring of colour round everything opaque: a thing that rings true glows at its edge."""
    out = Image.new("RGBA", (im.width + 2, im.height + 2))
    out.paste(im, (1, 1))
    src = out.load()
    ring = out.copy()
    rp = ring.load()
    for y in range(out.height):
        for x in range(out.width):
            if src[x, y][3]:
                continue
            if any(0 <= x + dx < out.width and 0 <= y + dy < out.height and src[x + dx, y + dy][3] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                rp[x, y] = colour
    return ring


def main():
    os.makedirs(OUT, exist_ok=True)
    sets = bake_ground()
    th = Things()
    bake_plain(th)
    bake_mill(th)
    bake_wheel(th)
    bake_rooms(th)
    bake_small(th)
    bake_variants(th)
    bake_m0(th)
    bake_m1(th)
    bake_m15(th)
    table, size = th.pack()
    json.dump({"tile": T, "sources": sources_hash(), "ground": sets, "frames": table, "anims": th.anims}, open(os.path.join(OUT, "world.json"), "w"), separators=(",", ":"))
    print(f"ground sets: {', '.join(sets)}")
    print(f"things: {len(table)} pictures on a sheet of {size[0]} by {size[1]}")


main()
