# Status

**Updated:** 2026-12-08. **Build:** 0.22.0. **Branch:** `m0-foundation`. **Play link:** https://unbound-arts-play.netlify.app

## The short version

- **M1, the vertical slice, is five stages of six in.** Art trees learned from what you do, Botany and Thornwick Wood, the lantern waking up, the Thornback fight and now the Seedvault and the common field.
- **0.11.0 (new):** a burrow under the Hollow leads to the Seedvault. Mend, Tune and Reveal each open part of it. The seed you find becomes a gold field in Hesper's yard, the old miller comes back, and a market opens. The yard stays changed for good.
- **New engine rule (D61):** some changes happen while you are away and show the next time you arrive.
- **People:** 6 to talk to (Hesper, Tam, Wren, Corin, Pell and Ivy) plus the lantern.
- **Feel check 3 (the oven pin):** No. Too handed to you, too short, no reward, no skills used. Mend is frozen (D57) and the effort went to M1, where finds need the Arts you have learned.
- **Stage 6 (0.11.1):** all 10 acceptance tests pass. Two real problems were found and fixed: a grafting dead end (D62) and sunbread that never left the Bag.
- **Feel check 4:** passed. Discoveries usually pull you on and the Thornback was the best moment by far.
- **0.12.0:** Tune became **Cracked Song** (D64). Echo Mend was tried and rejected the same day: it read as a puzzle.
- **0.13.0 (new):** Mend is now **Mend at the bench** (D67), a hands on craft with tools like brewing: unscrew, clean, heat and strike, fit, seal. Care sets rough, sound or fine.
- **Feel check 5:** the bench was too easy then unclear. Leanne: the minigames are not fun; she wants lots of skills, levelling up and fun stuff.
- **0.14.0 (new):** **no more minigames** (D68). Every Art is one press with a burst of light. **Every Art levels up with use**, with notices and a bar in the Arts panel.
- **0.15.0 (new):** **phone controls rebuilt** (D69). No more stick: tap where to go, tap a person or thing to walk over, tap it again to use it. **Play held upright** as well as sideways.
- **0.15.1 (new):** tap to walk **and** a thumb stick that appears under your thumb, both on by default (D70). Menu: Both, Tap only or Stick only.
- **0.22.0 (new):** **throw things** in the moth fight (D80): sparks, wick ends the moths drop and puffballs that grow on the cellar floor, each with its own burst. **Firebolt** costs mana and cools down, for when the Bag is empty. Darts come slower and less often. Feel check 7e is asked in the game.
- **0.21.1:** moth fight tuned (D79): smaller circles, less mana, shorter windows, five waves. Feel check 7c said it is **fun** and each move has a job; it was too easy and spammable.
- **0.21.0:** **mana** in fights (D78): Hum and Smudge cost mana, Flare burns a lantern spark, the hum has a visible circle, Smudge is a shield, four waves and a tougher Wick Mother. More Art levels mean more mana.
- **0.20.0:** **the moth fight, rebuilt** (D77): a button for each move, three waves, two darts at once, the Wick Mother. **Playtest mode** can now snap a picture with feedback, take a typed answer when no choice fits and listen to a spoken one.
- **Feel check 7, round 2:** still unclear, too easy, too short. Rebuilt. Round 3 (Feel check 7b) is asked in the game.
- **0.19.0:** **playtest mode** (D75): the game pauses to ask Leanne questions and has a Note to Claude button; answers reach Claude automatically. **The moth fight explains itself** (D76): an animation for every move, dizzy moths marked, a fight line saying what is happening, a first time how to.
- **Feel check 7:** first round answered (the darts read; the rest did not). Asked again inside the game.
- **0.18.0:** **wickmoths**, a second kind of fight in the mill cellar (D74). Hum or smudge smoke makes them reel, a flare sends them off. Apothecary level 3 teaches **Smudge**. Salves heal in fights. The reward makes your lantern brighter for good.
- **0.17.0:** **level 3 powers** (D73). Artifice teaches **Tinker**, Resonance teaches **Listen**, Botany teaches **Coax**. Each works on things you already know and leads to 8 new discoveries.
- **0.16.0:** a third way to walk on a phone: a **fixed pad** in the corner (D72). Menu: Tap and stick, Tap and pad, Tap only, Stick only. The resting stick sits higher.
- **Feel check 6: passed.** Both ways of walking stay; upright feels good. 0.15.2 keeps the stick faintly in view and makes a tap walk instantly (D71).
- **Next:** new powers at level milestones (about 4 hours), then more creatures to fight (about 6 hours).

**Practice links:** `?try=mend`, `?try=mend1`, `?try=song`, `?try=screens`, `?try=wood`, `?try=hollow`, `?try=vault` and `?try=moths` drop you into each new part without touching your real save.

## Where everything lives

| | What | Where |
|---|---|---|
| 🎮 | Play link | https://unbound-arts-play.netlify.app (Netlify site `unbound-arts-play`) |
| 📦 | Code | Private GitHub repository `leannessharzer-droid/unboundarts`. Build 0.3.0 is on branch `proof-3-pipeline`. Earlier proofs keep their own branches: `proof-1b-mill-heart` and `proof-2-world-art`. |
| 📘 | Design document | `docs/design/The_Unbound_Arts_Game_Design.txt` |
| 🗺️ | Master plan v1.1 | `docs/plan` |
| 🔁 | Proof 1B design | `docs/PROOF_1B_DESIGN.md` |
| 🎨 | Proof 2 art and what was learned | `docs/PROOF_2_ART.md`, with the pictures in `docs/proof2` |
| ⚗️ | M0: the remedy bench | `docs/M0_FOUNDATION.md` |
| 🛠️ | Proof 3: how art gets into the game | `docs/PROOF_3_PIPELINE.md`. Source art in `art/world`, baked by `tools/bake_art.py` |
| 🧾 | Decisions and features | `docs/DECISIONS.md` and `docs/FEATURE_LEDGER.md` |
| 🧪 | Playtest questions and reports | `docs/PLAYTESTS.md` |

## Done

| | What | Proof |
|---|---|---|
| ✅ | Master plan v1.1, stress tested | `docs/plan` |
| ✅ | Repository, branch rules, build and test pipeline | `README.md` |
| ✅ | Rules engine: Senses, verbs and tags | 91 unit tests |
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
| ✅ | **Proof 3, the art in the playable toy** | **Passed on Claude's own testing (D47).** Every thing has a picture in every state, checked by a test. The whole story, a phone and the awkward corners pass in real Chrome. |
| ✅ | **M0 part one: the remedy bench** | Built and tested by keys, finger and gamepad. Waiting on Leanne's feel check. |
| ✅ | Ways in and out you walk through, insides as their own places | Unit tests and the laptop run, which walks in and out five times |
| ✅ | **The oven, investigate and find (0.6.0)** | A clue in the world, Hesper's lead to the maker, a tin that appears once you know to look. Played in the full story by mouse. |
| ✅ | **M1 stages 1 to 5 (0.7.0 to 0.11.0)** | Art trees, Botany and Thornwick Wood, the lantern wakes, the Thornback, the Seedvault and the common field. See `docs/M1_SLICE.md`. Six browser runs pass. |
| ✅ | Old saves never load into a wall | Unit test with the exact spot the old mill floor used |

## Waiting on Leanne

Feel check 7d, inside the game: https://unbound-arts-play.netlify.app/?try=moths&playtest=fc7d

## Next, in order

| | Stage | What it is | Starts when |
|---|---|---|---|
| ⭐ | Milestone powers | Level 3 done (0.17.0). The next set follows, same pattern | Now |
| ⚔️ | More fights | Wickmoths done (0.18.0). Next: the sleeper under the Hollow | Now |
| 🗺️ | M2 | Decided after Feel check 4 | Later |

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
| ⏱️ | Speed on built in graphics | The road map stands about two hundred pictures, all from one sheet so they go to the graphics chip together. Light, but not measured on Leanne's laptop. Playtest 3 asks. |
| 🖼️ | The art up close | Claude looked at every place in the real game. The player's standing pose is borrowed from the walk and people do not breathe. |

## Reading Leanne's playtest answers (D75)

`curl "https://unbound-arts-play.netlify.app/api/playtest?token=KEY"` lists every answer and note, oldest first (add `&since=<key>` for newer ones only). The key is the Netlify setting `PLAYTEST_READ_TOKEN` (secret, production, functions). If it is lost, set a new one with the Netlify tools; nothing else changes. Questions for each check live in `src/content/playtests.json`.

## How to pick this up in a new session

1. Read `docs/design/The_Unbound_Arts_Game_Design.txt`, then the master plan, then `docs/PROOF_1B_DESIGN.md`, then this file.
2. `npm install`, `npm test`, `npm run build`, serve `dist` on port 4173 and `npm run e2e`. Everything should pass before any change.
3. Work on a stage branch. Update the feature ledger and the decision log in the same change as the code.
4. New character art goes through `tools/pack_sprites.py`. New world art goes into `art/world` and through `tools/bake_art.py`. Both write the sheets and tables the game reads. Never edit those by hand.
5. `node test/e2e/tour.mjs` takes pictures of set places in the real game. Use it to look at art changes.
