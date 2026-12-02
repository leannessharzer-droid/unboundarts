"""Builds the before and after sheet for a look test: the game as it is beside the same scene in new art.

Usage: python3 tools/compare_sheet.py <out.png> <title> <subtitle> <footer> <row name> <before.png> <after.png> [more rows...]
Pictures are placed at their own size, never resized, so every pixel of the art is shown as drawn.
"""
import sys
from PIL import Image, ImageDraw, ImageFont

SERIF = "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANS_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BG, PANEL, TEXT, MUTED, MOSS, AMBER, LINE = "#14110f", "#1f1b18", "#f0e7d6", "#b8ac98", "#9db886", "#e7a93e", "#4a4037"

out, title, subtitle, footer = sys.argv[1:5]
rest = sys.argv[5:]
rows = [(rest[i], Image.open(rest[i + 1]).convert("RGB"), Image.open(rest[i + 2]).convert("RGB")) for i in range(0, len(rest), 3)]
w, h = rows[0][1].size
pad, gap, head, tag, cap, foot = 56, 28, 190, 64, 58, 84
W = pad * 2 + w * 2 + gap
H = head + tag + len(rows) * (h + cap) + foot
sheet = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(sheet)
f_title, f_sub, f_tag, f_cap, f_foot = (ImageFont.truetype(SERIF, 62), ImageFont.truetype(SANS, 27), ImageFont.truetype(SANS_BOLD, 22),
                                        ImageFont.truetype(SERIF, 32), ImageFont.truetype(SANS, 22))
d.rectangle((pad, 54, pad + 8, 150), fill=MOSS)
d.text((pad + 30, 40), title, font=f_title, fill="#dfeccf")
d.text((pad + 32, 122), subtitle, font=f_sub, fill=MUTED)
x1, x2 = pad, pad + w + gap
ty = head
for x, label, colour in ((x1, "NOW: PLAIN SHAPES", MUTED), (x2, "PROOF 2: PIXEL ART", AMBER)):
    tw = d.textlength(label, font=f_tag)
    d.rounded_rectangle((x, ty, x + tw + 36, ty + 42), radius=21, fill=PANEL, outline=colour, width=2)
    d.text((x + 18, ty + 8), label, font=f_tag, fill=colour)
y = head + tag
for name, before, after in rows:
    d.text((x1, y + 4), name, font=f_cap, fill=TEXT)
    y += cap
    for x, im in ((x1, before), (x2, after)):
        sheet.paste(im, (x, y))
        d.rectangle((x - 1, y - 1, x + w, y + h), outline=LINE, width=1)
    y += h
d.text((pad, y + 30), footer, font=f_foot, fill=MUTED)
sheet.save(out, optimize=True)
print("saved", out, sheet.size)
