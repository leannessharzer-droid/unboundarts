# Status

**Updated:** 2026-12-02. **Build:** 0.2.1. **Branch:** `proof-2-world-art`. **Play link:** https://unbound-arts-play.netlify.app

## The short version

- **Two of the three proofs have passed in one day.** Fun (Proof 1B) and art (Proof 2).
- **Proof 1B passed.** Leanne played it in under 10 minutes and answered Yes to wanting to use both Arts, Yes to caring about the thrum and Yes to the rewards feeling real.
- **Proof 2 passed.** She looked at the yard and the mill in new pixel art beside the game as it is. The people and the world belong together, she loves the look and nothing is off.
- **The play link still shows build 0.2.1**, with art for the people and plain shapes for the world. The new world art exists as pictures only.
- **Next is Proof 3:** the same art in the playable toy.

## Where everything lives

| | What | Where |
|---|---|---|
| 🎮 | Play link | https://unbound-arts-play.netlify.app (Netlify site `unbound-arts-play`) |
| 📦 | Code | Private GitHub repository `leannessharzer-droid/unboundarts`. The playable build is on branch `proof-1b-mill-heart`. The world art and its pictures are on `proof-2-world-art`. |
| 📘 | Design document | `docs/design/The_Unbound_Arts_Game_Design.txt` |
| 🗺️ | Master plan v1.1 | `docs/plan` |
| 🔁 | Proof 1B design | `docs/PROOF_1B_DESIGN.md` |
| 🎨 | Proof 2 art and what was learned | `docs/PROOF_2_ART.md`, with the pictures in `docs/proof2` and the art in `art/proof2` |
| 🧾 | Decisions and features | `docs/DECISIONS.md` and `docs/FEATURE_LEDGER.md` |
| 🧪 | Playtest questions and reports | `docs/PLAYTESTS.md` |

## Done

| | What | Proof |
|---|---|---|
| ✅ | Master plan v1.1, stress tested | `docs/plan` |
| ✅ | Repository, branch rules, build and test pipeline | `README.md` |
| ✅ | Rules engine: Senses, verbs and tags | 54 unit tests |
| ✅ | Content checker that refuses dead ends and loose ends | Runs in the tests and at every load |
| ✅ | Saving with versions, copy, load and a kept version 1 save | `test/fixtures/save.v1.json` |
| ✅ | Bot players | 300 random players all reach the end |
| ✅ | Proof 1, the mill toy | Played by Leanne. Did not pass. Recorded in `docs/PLAYTESTS.md` |
| ✅ | **Proof 1B, the mill: second attempt** | **Played by Leanne. Passed.** Recorded in `docs/PLAYTESTS.md` |
| ✅ | **Proof 2, the look of the world** | **Looked at by Leanne. Passed.** 19 credits. Recorded in `docs/PLAYTESTS.md` and `docs/PROOF_2_ART.md` |
| ✅ | Proof 1B: 2 maps, 24 things, 2 people with faces, 2 Arts, a friend, 1 tool function, 10 hands on interactions of 4 kinds, 24 discoveries, 13 leads with 3 hints each | Played start to finish in real Chrome with real keys and mouse |
| ✅ | Answers in talk, a voice Hesper remembers, names the player chooses | Laptop run and unit tests |
| ✅ | Pixel art for Hesper, Tam, the player and the thrum | In the build. A test checks every sprite the content names exists |
| ✅ | Keyboard, mouse and touch | Laptop run and phone run |
| ✅ | Play log and six question end card | Laptop run reads the copied text line by line |
| ✅ | Play link on Netlify | The laptop run and the phone run both pass against the live link |

## Waiting on Leanne

**A go for Proof 3.** It is several hours of building and uses more of the art credits.

## Next, in order

| | Stage | What it is | Starts when |
|---|---|---|---|
| 🔧 | Proof 3: pipeline | The art from Proof 2 running in the playable toy on the play link, including what is not drawn yet: inside the mill, the cellar, the Waylodge wall and the changed looks of things. The wheel, the water and the fire move. One recorded sound, if a sound source is agreed. | Leanne says go |
| 🌱 | M0: the foundation slice | The Waylodge, a road and the mill with real art, the first three Arts, the first profession and a creature that follows and helps. | All three proofs pass |

## What Playtest 2 changed in the plan

| | Finding | What it changes |
|---|---|---|
| 🔗 | Every reward as the key to the next want worked | It is the rule for all content (D24) |
| 🐾 | She cared about the thrum | A creature that follows and helps moves into the foundation slice |
| 🕳️ | Her favourite new thing was sending it into gaps | New activities lean first toward choosing where a helper acts, before more dexterity screens (D35) |
| 🧭 | Her only stuck spot was a thing she could not see from where she stood | The next link of the chain must always show itself (D34) |
| ⏱️ | She plays twice as fast as estimated | Play time estimates are halved (D37) |

## What has not been checked

Claude can run the game, press its buttons and measure it. Claude cannot feel it or hear it. So:

| | Not checked | What was done instead |
|---|---|---|
| 👂 | How the sounds actually sound | Every sound was rendered and measured: all can be heard and none clip. Whether they are pleasant is Leanne's call. |
| 🎵 | Whether the quiet hurts | There is no music and no background sound. That is a known gap, not an oversight. |
| 🖐️ | How grinding and humming feel in the hand | The speeds and the size of the good band are first guesses. The play log will show how long each took. |
| 📱 | A real phone | Tested in Chrome set to a Pixel sized touch screen. A real Pixel may differ, mostly in how the address bar eats space. |
| 🎮 | A real gamepad | Tested with a simulated one only. |
| 🧭 | Safari and Firefox | Chrome only so far. |
| ⏱️ | Speed on built in graphics | The toy draws a few hundred simple shapes and five small pictures a frame, which is light. Not measured on Leanne's laptop. |
| 🖼️ | The art up close | Claude looked at every frame. The player's standing pose is borrowed from the walk and people do not breathe. The style is not final. |

## How to pick this up in a new session

1. Read `docs/design/The_Unbound_Arts_Game_Design.txt`, then the master plan, then `docs/PROOF_1B_DESIGN.md`, then this file.
2. `npm install`, `npm test`, `npm run build`, serve `dist` on port 4173 and `npm run e2e`. Everything should pass before any change.
3. Work on a stage branch. Update the feature ledger and the decision log in the same change as the code.
4. New character art goes through `tools/pack_sprites.py`, which writes the sheets and the table the game reads.
