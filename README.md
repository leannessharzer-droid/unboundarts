# The Unbound Arts

An open ended magical RPG by Oakroot Studio. You are Unbound: guild members swear to one Art and lose sight of the rest. You never swore, so you can learn them all.

This repository holds the real game, built in stages. Right now it holds **Proof 1: the mill toy**.

## Play it

**https://unbound-arts-play.netlify.app**

Works in Chrome on a laptop (keyboard and mouse) and on a phone held sideways (touch). About 20 minutes. Your progress saves by itself in that browser.

| | Keyboard | Phone | Gamepad |
|---|---|---|---|
| Walk | Arrows or WASD | Thumb on the left side of the screen | Left stick |
| Use and next | Space, E or Enter | The round button. Tap the words to move on. | A |
| Look | Q | The small Look button | X |
| Bag, Arts, Discoveries, Menu | B, K, J, M or Esc | The tabs along the top | Y, LB, RB, Start |
| Back | Esc | Close buttons | B |

## What Proof 1 is for

One question: **does learning the second Art make you want to run back to the mill?**

The toy is one place (the Waylodge yard and the old mill), two Arts (Artifice and Resonance) and three layers of the same mill. It is drawn with plain shapes on purpose. No art credits were spent. It is the first room of the real game on the real foundation, not a throwaway.

When you finish, the end card asks five quick questions and copies your answers and play log so you can paste them to Claude.

## Run it yourself

```
npm install
npm run dev        # play at the address it prints
npm run build      # makes the dist folder that goes on the play link
```

## Check it

```
npm run typecheck  # the code agrees with itself
npm test           # 36 tests of the rules, the content, saving and the bot players
npm run e2e        # three runs in real Chrome: the whole toy, a phone and the awkward corners
```

`npm run e2e` needs the built game served on port 4173 first: `npm run build`, then `python3 -m http.server 4173 --directory dist` in a second window. To test the live play link instead, put `TOY_URL=https://unbound-arts-play.netlify.app/` in front of any one of the three runs.

## How the code is laid out

| Folder | What lives there | Rule |
|---|---|---|
| `src/content` | The world as data: places, things, people, words, Arts, discoveries | No code. Checked every time it loads. |
| `src/core` | The rules: what you can do, what it unlocks, saving, hints, the bot player | No graphics. Fully tested. |
| `src/game` | The screen: the world, the hands on interactions, input and sound | Shows what the rules decide. Decides nothing itself. |
| `src/ui` | Menus, cards, prompts and touch controls | Plain web page elements over the game. |
| `test` | Unit tests, bot players and the browser playthroughs | A stage is not done until all of it passes. |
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
