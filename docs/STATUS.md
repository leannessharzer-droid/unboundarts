# Status

**Updated:** 2026-12-02. **Build:** 0.1.1. **Branch:** `proof-1-mill-toy`. **Play link:** https://unbound-arts-play.netlify.app

## The short version

- **Proof 1, the mill toy, is built and playable.** It is waiting on Leanne's playtest.
- **The question it asks:** does learning the second Art make you want to run back to the mill?
- **Nothing else starts until she answers.** A yes moves on to Proof 2 (art). A no means the core loop gets reworked first.

## Where everything lives

| | What | Where |
|---|---|---|
| 🎮 | Play link | https://unbound-arts-play.netlify.app (Netlify site `unbound-arts-play`) |
| 📦 | Code | Private GitHub repository `leannessharzer-droid/unboundarts`, branch `proof-1-mill-toy` |
| 📘 | Design document | `docs/design/The_Unbound_Arts_Game_Design.txt` |
| 🗺️ | Master plan v1.1 | `docs/plan` |
| 🧾 | Decisions and features | `docs/DECISIONS.md` and `docs/FEATURE_LEDGER.md` |
| 🧪 | Playtest questions and reports | `docs/PLAYTESTS.md` |

## Done

| | What | Proof |
|---|---|---|
| ✅ | Master plan v1.1, stress tested | `docs/plan` |
| ✅ | Repository, branch rules, build and test pipeline | `README.md` |
| ✅ | Rules engine: Senses, verbs and tags | 36 unit tests |
| ✅ | Content checker that refuses dead ends and loose ends | Runs in the tests and at every load |
| ✅ | Saving with versions, copy, load and a kept version 1 save | `test/fixtures/save.v1.json` |
| ✅ | Bot players | 300 random players all reach the end |
| ✅ | The mill toy: 2 maps, 17 things, 2 people, 2 Arts, 1 tool function, 7 hands on interactions, 16 discoveries, 10 leads with 3 hints each | Played start to finish in real Chrome |
| ✅ | Keyboard, mouse and touch | Laptop run and phone run |
| ✅ | Play log and five question end card | Laptop run reads the copied text |
| ✅ | Play link on Netlify | The laptop run and the phone run both pass against the live link |

## Waiting on Leanne

1. Play the toy for about 20 minutes on the laptop. A second go on the phone is a bonus.
2. Answer the five questions on the end card and press Copy.
3. Paste the result to Claude.

The exact questions, the answer choices and what each answer decides are in `docs/PLAYTESTS.md`. Every future playtest request must come with its own exact questions in the same way.

| # | Question | Answer choices |
|---|---|---|
| 1 | After you learned Mend, did you want to go back to the mill? | Yes · A bit · No |
| 2 | After you learned Tune, did you want to go back again? | Yes, even more · About the same · Less · No |
| 3 | Which felt better in your hands? | Mend · Tune · Both · Neither |
| 4 | Did the mill feel like a different place each visit? | Yes · Somewhat · No |
| 5 | Anything confusing, annoying or great? | Optional. A few words. |

## Next, in order

| | Stage | What it is | Starts when |
|---|---|---|---|
| 🎨 | Proof 2: art | The hardest four test with PixelLab: a walking person, a creature, a building and a ground tile set that all look like one world. It passes or we choose a fallback style. | Proof 1 gets a yes |
| 🔧 | Proof 3: pipeline | Real sprites and one recorded sound running in this same toy on the play link. | Proof 2 passes |
| 🌱 | M0: the foundation slice | The Waylodge, a road and the mill with real art, the first three Arts and the first profession. | All three proofs pass |

## What has not been checked

Claude can run the game, press its buttons and measure it. Claude cannot feel it or hear it. So:

| | Not checked | What was done instead |
|---|---|---|
| 👂 | How the sounds actually sound | Every sound was rendered and measured: all can be heard and none clip. Whether they are pleasant is Leanne's call. |
| 🖐️ | How the controls feel in the hand | Walking speed, snap distances and note windows are first guesses. The play log will show where time was lost. |
| 📱 | A real phone | Tested in Chrome set to a Pixel sized touch screen. A real Pixel may differ, mostly in how the address bar eats space. |
| 🎮 | A real gamepad | Tested with a simulated one only. |
| 🧭 | Safari and Firefox | Chrome only so far. |
| ⏱️ | Speed on built in graphics | The toy draws a few hundred simple shapes a frame, which is light. Not measured on Leanne's laptop. |

## How to pick this up in a new session

1. Read `docs/design/The_Unbound_Arts_Game_Design.txt`, then the master plan, then this file.
2. `npm install`, `npm test`, `npm run build`, serve `dist` on port 4173 and `npm run e2e`. Everything should pass before any change.
3. Work on a stage branch. Update the feature ledger and the decision log in the same change as the code.
