# Proof 2: the look of the world

**Date:** 2026-12-02. **Branch:** `proof-2-world-art`. **Asked for by:** Leanne ("Go, cap 150"). **Result:** looked at by Leanne the same day. **Passed.**

## The short version

- **The question:** do the ground, the buildings, the things and the people look like one world? Does Leanne like it?
- **Her answers:** they belong together (Yes), she likes the look (Love it) and nothing is off (Nothing, it is good).
- **What was made:** ground that blends (grass, path, flagstones and water), the mill with its wheel, an oven, a bench, a pump, a crate with the lantern, a scrap heap, a drain and two kinds of tree.
- **It is pictures, not play.** The art was laid over the real map with the real people by a small tool. Nothing in the game changed.
- **Cost:** 19 of the 150 credits allowed.

## At a glance

| | |
|---|---|
| 🖼️ **The picture she judged** | `docs/proof2/proof_2_before_and_after.png` |
| 🎨 **The art** | `art/proof2`, moved to `art/world` in Proof 3 |
| 🛠️ **The tool that builds the pictures** | `tools/mock_scene.py`, with one scene file for each picture in `art/world/scenes` |
| 💳 **Credits** | 19 spent. 131 of the cap left. |
| 🚦 **Verdict** | Passed. The style is chosen. |

## 1. What was made and how

| | What | How | Credits | Label |
|---|---|---|---|---|
| 🌱 | Grass and dirt path | PixelLab top down tileset, standard, 32 pixel tiles | 1 | ✅ Used |
| 🧱 | Grass and yard flagstones | Same, chained on the same grass tile so the grass is identical | 1 | ✅ Used |
| 💧 | Grass and water | Same, chained on the same grass tile | 1 | ✅ Used |
| 🏚️ | The mill, front view | PixelLab map object, asked for as a front elevation ("side" view), 288 by 224 | 1 | ✅ Used |
| 🏚️ | Four other mills | Three came out at an angle and one was plainer | 4 | ❌ Not used |
| 🌳 | Two trees | Map objects, 64 by 80 and 56 by 88 | 2 | ✅ Used |
| 🌳 | A third tree | Came out olive brown | 1 | ❌ Not used |
| 🔥 | Oven, crate with lantern, scrap heap, drain | Map objects, 32 to 64 pixels | 4 | ✅ Used |
| 🔨 | Bench and pump, second try | Map objects on smaller canvases | 2 | ✅ Used |
| 🔨 | Bench and pump, first try | Taller than the people | 2 | ❌ Not used |

## 2. What was learned about making art that fits

1. **Ask for buildings as a front view.** A building asked for from above comes out at an angle, with two walls running off diagonally. That cannot sit on a map made of squares. Asked for as a front elevation, it sits flat and its door faces the path.
2. **Chain every ground set on one grass tile.** Three sets that share the same grass meet without a seam.
3. **Lay the ground half a tile off the map.** Each drawn tile sits where four map squares meet. Every edge between two kinds of ground gets a drawn transition. A stream one square wide comes out one square wide.
4. **Bring the grass to the rest, not the rest to the grass.** The ground came out a brighter, yellower green than the grass painted under the mill, the oven and the trees. One colour shift on the ground greens fixed it for everything at once.
5. **Size the canvas to the people.** People are 36 pixels tall. A bench on a 64 by 48 canvas came out as tall as Hesper. On 56 by 36 it is waist high.
6. **Check every picture.** Eight of the nineteen were thrown away.

## 3. How the pictures were built

- The "now" pictures are real screenshots of build 0.2.1, with the camera held on a fixed spot and the words hidden.
- The "art" pictures are built by `tools/mock_scene.py`. It reads the same map file the game reads and the same character sheets, lays the ground tiles, stands the things and the people where the map says they stand and crops the same window the game shows.
- The people stand in exactly the same spots in both, so the only difference is the world.

## What should I pick

Already picked: this style. Proof 3 puts it into the playable toy.

## Next steps

- [x] Leanne looked at the pictures and answered three questions. Recorded in `docs/PLAYTESTS.md`.
- [ ] Proof 3: the art in the playable toy, on the play link.

## Things to double check

- **The mill is narrower than the map says.** The drawn mill is about five squares wide. The map's mill is eight. One of them has to change in Proof 3.
- **The colour shift is done by the picture tool.** For the game it has to be baked into the tile pictures.
- **Nothing moves yet.** The wheel, the water and the oven fire are still pictures.
- **Not drawn yet:** inside the mill, the cellar, the Waylodge wall and door, the things on the mill wall (lever, scratches, gap and sign) and the changed looks of things (oven shut or broken, crate without the lantern, the taken scrap heap).
- **Judged from two pictures.** A look can read differently in motion.
