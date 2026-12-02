"""Makes a character stand the way it walks.

PixelLab draws the standing poses and the walk separately, and the two do not always agree: the lodger's cape
came out long when standing and short when walking. This copies the first frame of each direction's walk over
the standing pose, so stopping never changes the outfit.

Usage: python3 tools/stand_from_walk.py <character folder holding Idle/rotations and Idle/animations/walk>
"""
import os, shutil, sys

root = os.path.join(sys.argv[1], "Idle")
for d in ["south", "west", "north", "east"]:
    first = os.path.join(root, "animations", "walk", d, "frame_000.png")
    if os.path.exists(first):
        shutil.copyfile(first, os.path.join(root, "rotations", d + ".png"))
        print("stand", d, "<- walk frame 0")
