# Proof 3: the art in the playable toy

**Build:** 0.3.0. **Date:** 2026-12-02. **Branch:** `proof-3-pipeline`. **Asked for by:** Leanne ("Go"). **Result:** waiting for Playtest 3.

## The short version

- **The question:** can the art from Proof 2 run in the real game, end to end, with the parts nobody had drawn yet?
- **What changed for the player:** the whole toy is drawn. The mill is a building you walk into. Its inside and the cellar are rooms. The Waylodge stands at the top of the yard with its door and chime.
- **Things move:** the waterwheel turns, water runs down the race when the sluice opens, the oven burns and smokes, the pump runs and flour hangs over the turning stones.
- **Every thing shows its changed looks:** a broken oven, a shut oven and a lit one, a crate with and without its lantern, a picked over scrap heap, an open sack, a lever loose and mended, marks before and after the lantern finds them.
- **Credits:** 17 more, so 36 of the 150 allowed for Proofs 2 and 3.

## At a glance

| | |
|---|---|
| 🎮 **Play link** | https://unbound-arts-play.netlify.app once Playtest 3 is asked for |
| 🛠️ **How art gets in** | `python3 tools/bake_art.py` reads `art/world` and writes `src/assets/world`. The game reads only the baked files. |
| 🧪 **Proof it works** | 59 unit tests, 300 bot players, the whole story in real Chrome, a phone by touch and the awkward corners |
| 💳 **Credits** | 17 spent in Proof 3. 36 of 150 in all. 114 left of the cap. |
| 🚦 **Verdict** | Waiting for Leanne |

## 1. The pipeline

Art goes one way only, so nothing drawn by hand in code can drift from the art.

| | Step | What happens | Where |
|---|---|---|---|
| 1️⃣ | Make | PixelLab draws a picture or a ground set. Each one is checked by eye before it is kept. | `art/world` |
| 2️⃣ | Bake | One tool reads every source picture, makes the changes the game needs and packs everything into two sheets and a table. | `tools/bake_art.py` |
| 3️⃣ | Name | Content names a picture by what it is (`oven`). A thing in a state shows `oven@lit` if that exists and plain `oven` if not. A moving picture is a list of frames. | `src/content/alderreach/world.json` |
| 4️⃣ | Show | The game lays the ground once per place and stands each picture on its spot, sorted by where it stands. | `src/game/paint.ts`, `src/game/scenes/WorldScene.ts` |
| 5️⃣ | Check | A test refuses any thing, any state or any scenery with no picture. Another refuses a bake older than its sources. | `test/content.test.ts` |

### What the bake does on the way

| | Change | Why |
|---|---|---|
| 🌿 | Brings the grass of the ground sets to the green of the things | The fix that Proof 2 found, now baked in once |
| 💧 | Makes a dry mill race from the path set | The race needed a look before the water comes |
| 🎡 | Cuts the wheel off the mill and draws it fresh for each frame | A turned picture of a wheel goes ragged at this size. A drawn wheel stays clean and its light stays where the sun is. |
| 🔥 | Makes the changed looks from the one picture each thing has | A cold oven with its door off, a bare crate, a picked over heap, an open sack, a flipped bench with a lens stand |
| 🧱 | Builds each room as one picture: back wall, side walls and the wall nearest the eye | The floor's edge wanders. The wall tops lap over it and make it straight. |
| ✏️ | Draws the smallest things pixel by pixel | A gap at the foot of a wall, a loaf, scratches and the violet letters, a lever on its plate. Small enough that drawing them exactly beat generating them. |

## 2. The mill became a building

The open question O8 asked which should change: the drawn mill (five squares wide) or the map's mill (eight). **The map changed.**

| | Before (0.2.1) | Now (0.3.0) |
|---|---|---|
| 🏚️ | A box of walls on the road map. A roof faded away when you stepped in. | A solid building on the road map. Its door is a way in. |
| 🚪 | The door tile opened when the sluice was mended. | The door is a way in that opens when the sluice is mended. Walk at it and you are inside. No button. |
| 🏠 | The inside was part of the road map. | The inside is its own room, eight squares by five, with a crate and barrels and a window. |
| 🕳️ | The ladder came up on the road map. | The ladder comes up inside the mill. |
| 🔔 | The Waylodge was a wall along the bottom of the yard. You only saw its roof. | The Waylodge stands at the top right of the yard. Its door and chime face you. |

**Things stayed where the story needs them.** Every thing kept its purpose and its words. The gap, the scratches, the lever and the sign moved onto the front wall of the drawn mill. The stones, the hatch, the sack and the bench moved inside.

**The friend still follows** through the door and up the ladder. **The hum of the stones** can be heard through the door from outside, so the teal Sense still points at the mill from the yard.

## 3. Old saves

A save from build 0.2.1 may stand the player on what is now solid building. On load, a saved spot inside a wall, a thing or a doorway is moved to the nearest named spot of the same place. A test proves it with the exact spot the old mill floor used.

## 4. What was made and what was thrown away

| | What | Credits | Label |
|---|---|---|---|
| 🏠 | The Waylodge front | 1 | ✅ Used |
| 🪨 | A strip of fieldstone for the mill's inside walls | 1 | ✅ Used |
| 🧱 | A strip of dark stone for the cellar wall | 1 | ✅ Used, the left part only |
| 🪵 | Plank floor and earth floor, each chained on one black | 2 | ✅ Used |
| ⚙️ | Millstones, sack, barrels, trapdoor shut and open, ladder, door bell, sign board | 8 | ✅ Used |
| 🎡 | A waterwheel | 1 | ❌ Drawn in the bake instead |
| 🧱 | A mill wall with posts and a shelf | 1 | ❌ Came out as panels, not a wall |
| 🪵 | A fence | 1 | ❌ Too small to read at this size |
| 🔧 | A sluice lever | 1 | ❌ Came out as a blur. Drawn in the bake instead. |
| | **In all** | **17** | **13 used** |

## 5. What is still missing on purpose

| | Missing | Why |
|---|---|---|
| 🔊 | One recorded sound | No sound source is agreed. PixelLab sound needs a higher plan. ElevenLabs is connected but untested and needs Leanne's yes. |
| 🎵 | Music | Same reason |
| 🫁 | People who breathe | Still a one pixel bob |
| 🌫️ | Night, weather, seasons | Not in the toy |

## Next steps

- [ ] Leanne plays build 0.3.0 and answers the six questions about function on the end card (Playtest 3).
- [ ] If it passes, all three proofs are done and M0, the foundation slice, can start.
- [ ] Decide the sound source with one question.

## Things to double check

- **Speed on built in graphics.** The road map stands about two hundred pictures, most of them trees. They all come from one sheet, so they are sent to the graphics chip together. Light for a laptop, but not measured on Leanne's.
- **The cellar wall.** Standing right in front of it, the player's head covers part of the deed. That is how walls work, but it may read as a fault.
- **Labels by the mill door.** After the end, four names can show at once by the door. The crowding rule only hides the ones beside the thing you are about to use.
- **The race fills tile by tile.** It reads as water running at speed. On a slow machine it may look steppy.
