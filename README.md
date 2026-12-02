# The Unbound Arts

An open ended magical RPG by Oakroot Studio. You are Unbound: guild members swear to one Art and lose sight of the rest. You never swore, so you can learn them all.

This repository holds the real game, built in stages. Right now it holds **Proof 3: the art in the playable toy**.

## Play it

**https://unbound-arts-play.netlify.app**

Works in Chrome on a laptop (keyboard and mouse) and on a phone held sideways (touch). About 10 minutes. Your progress saves by itself in that browser.

| | Keyboard | Phone | Gamepad |
|---|---|---|---|
| Walk | Arrows or WASD | Thumb on the left side of the screen | Left stick |
| Use and next | Space, E or Enter | The round button. Tap the words to move on. | A |
| Look | Q | The small Look button | X |
| Bag, Arts, Discoveries, Menu | B, K, J, M or Esc | The tabs along the top | Y, LB, RB, Start |
| Back | Esc | Close buttons | B |

## What Proof 3 is for

One question: **does the art Leanne chose in Proof 2 work in the real game, end to end?**

The story is the one that passed in Proof 1B: a lantern, a mill, a loaf and a thrum. Everything around it is now drawn. The mill is a building you walk into, with a room inside and a cellar below. The wheel turns, water runs, the oven burns. Every thing shows what has happened to it.

When you finish, the end card asks six quick questions about how it looked and ran and copies your answers and play log so you can paste them to Claude. How it was built is in `docs/PROOF_3_PIPELINE.md`.

**Earlier proofs:** Proof 1B (the fun) and Proof 2 (the look) both passed on 2026-12-02. Their answers are in `docs/PLAYTESTS.md`.

## Run it yourself

```
npm install
npm run dev        # play at the address it prints
npm run build      # makes the dist folder that goes on the play link
```

## Check it

```
npm run typecheck  # the code agrees with itself
npm test           # 59 tests of the rules, the content, the art tables, saving and the bot players
npm run e2e        # three runs in real Chrome: the whole toy, a phone and the awkward corners
python3 tools/bake_art.py   # after any change in art/world: rebuilds the world art the game loads
```

`npm run e2e` needs the built game served on port 4173 first: `npm run build`, then `python3 -m http.server 4173 --directory dist` in a second window. To test the live play link instead, put `TOY_URL=https://unbound-arts-play.netlify.app/` in front of any one of the three runs.

## How the code is laid out

| Folder | What lives there | Rule |
|---|---|---|
| `src/content` | The world as data: places, things, people, words, Arts, discoveries | No code. Checked every time it loads. |
| `art/world` | World art as it came from PixelLab: ground sets, buildings and things | Kept as made. Every change happens in the bake. |
| `src/assets` | Character sheets, faces, the baked world art and the tables that describe them | Written by `tools/pack_sprites.py` and `tools/bake_art.py`. Never edited by hand. A test fails if the bake is out of date. |
| `src/core` | The rules: what you can do, what it unlocks, saving, hints, the bot player | No graphics. Fully tested. |
| `src/game` | The screen: the world, the hands on interactions, input and sound | Shows what the rules decide. Decides nothing itself. |
| `src/ui` | Menus, cards, prompts and touch controls | Plain web page elements over the game. |
| `test` | Unit tests, bot players and the browser playthroughs | A stage is not done until all of it passes. |
| `tools` | Scripts that turn downloaded art into what the game loads | Run by hand when art changes. |
| `docs` | The plan, the design document, decisions and the feature ledger | Updated in the same change as the code. |

## Working rules

- `main` holds approved stages only. Each stage is built on its own branch and joins `main` after Leanne plays it and says yes.
- Every feature gets a row in `docs/FEATURE_LEDGER.md`: what the player does, the reward, what gets saved and how it was tested.
- Every choice that would be costly to undo gets a row in `docs/DECISIONS.md`.
- Save files from every released version are kept in `test/fixtures` forever. Each new version must still load all of them.
- Every playtest request comes with exact questions, answer choices and what each answer decides. They are kept in `docs/PLAYTESTS.md`.

## Where to read more

- `docs/design/The_Unbound_Arts_Game_Design.txt` is Leanne's design document. It is the authority on what the game should feel like.
- `docs/plan/Unbound_Arts_Master_Plan_v1_1.docx` is the master plan (a plain text copy sits beside it).
- `docs/DECISIONS.md`, `docs/FEATURE_LEDGER.md` and `docs/STATUS.md` say what is built, why and what comes next.
- `docs/PLAYTESTS.md` holds the exact questions for each playtest and what was reported.
