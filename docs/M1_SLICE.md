# M1: the vertical slice

**Started:** 2026-12-02. **Branch:** `m0-foundation` until the slice has its own branch. **Asked for by:** Leanne ("Just build it").

## The short version

- **Why M1 now:** Mend was polished past what one small verb deserves (D57). The giant idea is that every discovery gives a new way to play. M1 is the first build that can show it.
- **What M1 must hold (master plan):** village, Waylodge, forest, one underground site, 6 to 8 people, 2 to 3 creatures, three linked Arts, the lantern evolving, one obstacle with two solutions, one fight and one restoration. 45 to 90 minutes of play.
- **Gate:** all 10 acceptance tests in the design document pass. Then one feel check: do the discoveries make you want to keep going?

## Stages

| | Stage | What it adds | Status |
|---|---|---|---|
| 1️⃣ | Discovery graph | Real trees for each Art. Nodes learned by doing, by a teacher or by a clue. Perks that change how a screen plays. Shapes one step away. | ✅ 0.7.0 |
| 2️⃣ | Botany and the forest | The third linked Art. Graft out in the world. A forest with a teacher. | ✅ 0.8.0 |
| 3️⃣ | The lantern wakes | The lantern becomes a companion with opinions, remarks and a perk choice | ✅ 0.9.0 |
| 4️⃣ | Creatures and one fight | Creature study, a real time fight where each Art adds a move, and a way through without fighting | ✅ 0.10.0 |
| 5️⃣ | Underground, two solutions, restoration | An underground site, one obstacle with two working answers, a village project with a lasting change, more people | ✅ 0.11.0 |
| 6️⃣ | The ten acceptance tests | Checked one by one, then Leanne's feel check | ✅ 0.11.1, Feel check 4 waiting |

## 1. The discovery graph (0.7.0)

| | Rule | How it works |
|---|---|---|
| 🌳 | A node is learned from facts | One of its ways in holds and every node it comes after is learned. Nothing to click, nothing to spend. |
| 🚪 | Ways in | Use (a verb used on so many different things), a teacher (a flag from talk), a clue or a deed. Each says how in plain words once the node is in view. |
| ✋ | Kinds | Action (something new to do), perk (a screen plays differently), knowledge |
| 🔭 | One step teases | A node shows only when the nodes before it are learned. A node marked as a shape shows as "? ? ?" when one node before it is learned. |
| 🧾 | The checker | Every way in must be possible, at most three nodes before any node, no loops, and a perk must really change something |

| Art | Nodes |
|---|---|
| ⚙️ Artifice | Mend. **Quick hands** (perk: parts turn the right way round as you seat them), learned by mending four different things. **Fine fitting**, learned by fitting the lens. |
| 🔔 Resonance | Tune. **Answering**, learned by humming the thrum out. **Steady ear** (perk: the right note is wider), learned by tuning three different things. |
| 🧪 Apothecary | New as an Art: Hesper teaches it when she opens the workroom. Remedies. **Careful hand** (perk: gold lasts longer on the heat), learned by brewing a fine remedy. |

Old saves learn every node their facts already earned, quietly, on load.

## 2. Botany and Thornwick Wood (0.8.0)

| | What | How it plays |
|---|---|---|
| 🌲 | **Thornwick Wood** | East of the yard. The path opens once the thrum's paw is dressed. Hesper says Wren cut the brambles back. |
| 👩🏾‍🌾 | **Wren**, the hedge keeper | Teaches Botany on the spot. Reacts to what you grow. |
| ✂️ | **Cuttings** | Glowcap spawn from the log by the pond. A cane from the bramble. Each plant shares one trait. |
| 🌿 | **Graft** | Out in the world, not on a screen. Bind a cutting into a living root: the stump in the wood or the old hedge in Hesper's yard. The root changes for good. |
| 💡 | **Lamp hedge** | Glow on a root. Its buds hold pale blue light. Moths come (they matter in stage 4). |
| 🌹 | **Thorn hedge** | Thorns on a root. Nothing gets through in a hurry. |
| ✨ | **Double graft**, learned by doing | Graft with both kinds and the tree adds a new action: a second graft low on a root that already carries one. Glow and thorn together make **witchlight thorn**, which nobody in the valley has grown. |

**Art made:** Wren (2 generations, plus 1 for her game size), the glowcap log, the bramble and the hedge stump (one each). The three grafted looks are drawn by the bake from the stump. **7 generations in all.**

**Tested:** unit tests, 300 bots, and a new browser run (`test/e2e/wood.mjs`) that walks in from the yard, learns Botany, tries a graft with nothing to graft, takes both cuttings, grafts both roots, learns Double graft and grows witchlight thorn.

**Try it:** https://unbound-arts-play.netlify.app/?try=wood

## 3. The lantern wakes (0.9.0)

The design document's lantern chain, step 5: woken through knowledge and a ritual, it gains a personality, points out things and lets you choose how it grows.

| | Step | What the player does |
|---|---|---|
| 🗣️ | Knowledge | Hesper: the old Waylodge keepers woke their lamps on the hearthstone. Their own note, and something living that glows. |
| 🍄 | Three Arts meet | Glowcap spawn from the wood (Botany). The lensed lantern (Artifice). Its own two notes (Resonance). |
| 🔥 | The ritual | Set it on the Waylodge hearth and sing it its two notes. A Tune with two bands, tighter than the first. |
| 💬 | It talks | From the Bag: "Talk to it". It has opinions about Hesper, the guilds and you. |
| 🌗 | It grows one way | **Seek:** a small flame over the nearest thing here you have never done anything with, waiting at the screen's edge if it is off screen. **Shine:** a much wider light in dark places. |
| 👀 | It notices | Remarks by itself, once each: the cellar wall, the millstones, the wood, your lamp hedge. Leads, never errands (master plan rule). |

**New systems, reusable for every companion to come:** remarks (things a companion says once, when their moment comes) and talking to an item in the Bag.

**Art made:** the hearth (1 generation).

## 4. Creatures and the fight (0.10.0)

| | What | How it plays |
|---|---|---|
| 🦋 | **The moths** | Look closely at a lamp hedge and a moth leaves you a scrap of bark with a map on it. The chain from the design document: a luminous graft, moths drawn to it, a hidden place. |
| 🗺️ | **The Hollow** | East of the wood, opened by the moths' map. Wren warns you what lives there. |
| 🐗 | **The Thornback** | A boar with thorns down its back, guarding a rock with a mouth under it. |
| ⚠️ | **It warns** | Head down, a red line on the ground: that is where it will charge, and the line does not follow you. Step out of it. |
| 🔔 | **Resonance in a fight** | Look at it once you know Resonance and you hear its note. Hum it close and it is dazed. |
| 🌹 | **Botany in a fight** | A thorn hedge grafted in its path catches the charge and holds it. |
| 🏮 | **The lantern in a fight** | While it is dazed or caught, flare the lantern. Three flares and it flees the Hollow for good. |
| 🧪 | **Or no fight at all** | While it is held, look again and you see a thorn deep in its foreleg. Treat it with a salve (Apothecary) and it lies down by the rock like an old dog. |
| ❤️ | **Three hearts** | Shown only near a fight. Out of hearts and you come to at the Waylodge. Nothing is lost. |

**Rules:** `src/core/creature.ts`, with six unit tests (the warning fixes the line, stepping aside avoids the hit, walls only shake it, thorns hold it, three flares, treating it). Bots open it up the same two ways a player can.

**Tested in Chrome, keyboard only:** the moths, Wren, studying it, dodging a real charge, humming, looking, three flares. Then a second run through the practice link: caught in the thorns, the thorn seen, the salve, calm.

**Art made:** the Thornback (1 generation, four sides). **10 generations in M1 so far.**

**Try it:** https://unbound-arts-play.netlify.app/?try=hollow (a thorn hedge already grown, a salve in the Bag).

## 5. The Seedvault and the common field (0.11.0)

| | What | How it plays |
|---|---|---|
| 🕳️ | **The burrow** | Once the Thornback is calm or gone, the burrow under the Hollow rock is open. Rungs go down. Somebody built this. |
| 🏛️ | **The Seedvault** | An underground keep of the Common Arts. Three of your Arts each open one part of it. |
| ⚙️ | **Artifice** | Mend the seed press and its chain hauls a panel back. A seed cabinet is behind it. |
| 🔔 | **Resonance** | Tune the vault bell and the worn plaque can be heard: "Sow where the light stays." |
| 👁️ | **Reveal** | One drawer in the cabinet glints violet. Inside is sunbarley seed. |
| 🌾 | **Botany, the restoration** | Sow it in the bare plot in Hesper's yard. The frost off the wood kills it. Graft a glowcap onto the old hedge beside it and the lamp hedge keeps the frost off. Go away and come back: a gold field. You learn Sowing. |
| 🌱 | **Things that grow while you are away** | A new engine rule (D61): a change can wait until the player next arrives in a place. Hundreds of plants, repairs and rumours can use it. |
| 🧑‍🌾 | **Corin** | The old miller comes back when the barley stands. Bring him a sheaf and he grinds it and bakes the first sunbread. |
| 🏪 | **The market** | Give Hesper the sunbread and by morning there is a stall in her yard. Pell the trader sells and gives greywort. The yard stays changed for good. |
| 🦋 | **Ivy** | The moth catcher arrives in the wood once the moths come back. She reads moth maps and remembers how the Hollow ended. |
| 🔀 | **One obstacle, two answers** | The Thornback guards the burrow: drive it out with flares, or treat it and it lets you by. Both open the Seedvault. Ivy remembers which. |

**People now:** Hesper, Tam, Wren, Corin, Pell and Ivy to meet, Odile through her notes and tin, and the lantern. **6 people to talk to, inside the 6 to 8 the plan asks for.**

**Tested in Chrome, keyboard only:** `test/e2e/vault.mjs` plays the whole chain: down the burrow, the press, the plaque before and after the bell, Reveal, sowing, the cold ground, the hedge, away and back, reaping, Corin, Hesper and Pell. Pictures checked: the plot sown, grown and reaped, the mended press.

**Art made:** seed cabinet, seed press, plot and stall (4 generations), Corin, Pell and Ivy (2 each, then 1 each for the small size). The burrow and the field states are drawn by the bake. **About 23 generations in M1 so far.**

**Try it:** https://unbound-arts-play.netlify.app/?try=vault (the Thornback already calm, a glowcap cutting in the Bag).

## 6. The ten acceptance tests (0.11.1)

Most are checked by code in `test/acceptance.test.ts` (11 tests). The rest by the browser runs or by Leanne.

| # | Acceptance test | Result | How it was checked |
|---|---|---|---|
| 1 | Learn the controls with no guide, recover from a crafting mistake | ✅ by code, 🙋 by feel | Every screen shows its keys. Puzzle tests prove a wrong try costs nothing (Mend, grinding, brewing). Whether a new player needs no guide is Feel check 4, question 3. |
| 2 | Every item has a use, clue or trade value; the Bag stays readable | ✅ after a fix | Code finds every item's use. **Found:** sunbread stayed in the Bag forever. Hesper now takes it. At the end of everything the Bag holds 6 things or fewer. |
| 3 | A skill unlock adds a real new action | ✅ | Every Art's verbs open actions on things in the world and none before they are learned. Perks change how screens play. |
| 4 | A known place gains something new later | ✅ | The Hollow gains the burrow; the yard gains the plot, the field and the market. |
| 5 | One obstacle with two working answers | ✅ | 40 bots: some drive the Thornback out, some calm it; every one still reaches the Seedvault and the market. |
| 6 | The lantern's upgrade works and survives save and load | ✅ | Code, and the vault browser run now saves and loads the real way. |
| 7 | A village project changes the world for good, no upkeep | ✅ | No effect in the game can undo a flag. Bots wander 150 more steps after the market opens: it stays. Checked again after a real load. |
| 8 | Hints prevent getting stuck; nothing missable | ✅ after a fix | **Found a dead end:** grafting bramble onto both roots left no way to learn double grafting, so the lamp hedge, the Hollow and the field could never happen. Wren now notices and teaches it (D62). 60 bots finish every lead. Every lead has three hints. |
| 9 | Save and load keeps everything, no doubled rewards | ✅ | Saves taken at 20 points inside M1 load back identical, then play on with nothing doubled. |
| 10 | No fake buttons or empty promises | ✅ | The words are checked for promises of missing things. Every menu button is pressed in the extras browser run. |
