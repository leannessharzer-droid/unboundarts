# Status

**Updated:** 2026-12-02. **Build:** 0.2.0. **Branch:** `proof-1b-mill-heart`. **Play link:** https://unbound-arts-play.netlify.app

## The short version

- **Proof 1B is built, tested and on the play link.** It is the mill toy rebuilt around the three things Leanne said were missing: a reason to care, something new to do and a payoff she can feel.
- **It is one chain now.** A mill of your own, flour, bread, a lesson, a friend, a lens, a deed. Each reward is the key to the next want.
- **Three new things to do:** grind grain, hum a creature out of hiding and send it into gaps.
- **Real pixel art** for the two people, the player and the thrum. 72 of the 150 credits Leanne allowed were spent. The world is still plain shapes.
- **Waiting on Leanne** to play it and answer six questions on the end card.

## Where everything lives

| | What | Where |
|---|---|---|
| 🎮 | Play link | https://unbound-arts-play.netlify.app (Netlify site `unbound-arts-play`) |
| 📦 | Code | Private GitHub repository `leannessharzer-droid/unboundarts`, branch `proof-1b-mill-heart` |
| 📘 | Design document | `docs/design/The_Unbound_Arts_Game_Design.txt` |
| 🗺️ | Master plan v1.1 | `docs/plan` |
| 🔁 | Proof 1B design | `docs/PROOF_1B_DESIGN.md` |
| 🧾 | Decisions and features | `docs/DECISIONS.md` and `docs/FEATURE_LEDGER.md` |
| 🧪 | Playtest questions and reports | `docs/PLAYTESTS.md` |

## Done

| | What | Proof |
|---|---|---|
| ✅ | Master plan v1.1, stress tested | `docs/plan` |
| ✅ | Repository, branch rules, build and test pipeline | `README.md` |
| ✅ | Rules engine: Senses, verbs and tags | 53 unit tests |
| ✅ | Content checker that refuses dead ends and loose ends | Runs in the tests and at every load |
| ✅ | Saving with versions, copy, load and a kept version 1 save | `test/fixtures/save.v1.json` |
| ✅ | Bot players | 300 random players all reach the end |
| ✅ | Proof 1, the mill toy | Played by Leanne. Did not pass. Recorded in `docs/PLAYTESTS.md` |
| ✅ | Proof 1B: 2 maps, 24 things, 2 people with faces, 2 Arts, a friend, 1 tool function, 10 hands on interactions of 4 kinds, 24 discoveries, 13 leads with 3 hints each | Played start to finish in real Chrome with real keys and mouse |
| ✅ | Answers in talk, a voice Hesper remembers, names the player chooses | Laptop run and unit tests |
| ✅ | Pixel art for Hesper, Tam, the player and the thrum | In the build. A test checks every sprite the content names exists |
| ✅ | Keyboard, mouse and touch | Laptop run and phone run |
| ✅ | Play log and six question end card | Laptop run reads the copied text line by line |
| ✅ | Play link on Netlify | The laptop run and the phone run both pass against the live link |

## Waiting on Leanne

**Playtest 2.** About 20 to 25 minutes on the laptop. The exact questions, the answer choices and what each answer decides are in `docs/PLAYTESTS.md`.

Proof 1B passes if she answers Yes to both "did you want to go and use it" questions. She must also not answer No to caring about the thrum or to the rewards feeling real.

## Next, in order

| | Stage | What it is | Starts when |
|---|---|---|---|
| 🧪 | Playtest 2 | Leanne plays Proof 1B and answers six questions. | Now |
| 🎨 | Proof 2: art for the world | The hardest part of the art test that is left: a building, a ground tile set and things that look like one world with the people already made. It passes or we choose a fallback style. | Proof 1B gets a yes |
| 🔧 | Proof 3: pipeline | World art and one recorded sound running in this same toy on the play link. | Proof 2 passes |
| 🌱 | M0: the foundation slice | The Waylodge, a road and the mill with real art, the first three Arts and the first profession. | All three proofs pass |

If Proof 1B does not get a yes, the table in `docs/PLAYTESTS.md` says what happens instead for each answer.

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
