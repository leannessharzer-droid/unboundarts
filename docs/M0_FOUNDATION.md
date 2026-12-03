# M0: the foundation slice, part one

**Build:** 0.4.0. **Date:** 2026-12-02. **Branch:** `m0-foundation`. **Result:** built and tested. Waiting on one human check: how the bench feels.

## The short version

- **M0 in the master plan:** one small village, pick up, inspect and use, inventory, saving and **one apothecary bench** with forgiving timing and every input. The first four were already in the toy. This build adds the bench.
- **The bench is a real link in the chain, not a side screen.** The thrum cuts its paw on the lens glass, so it will not go down the drain. Hesper opens the Waylodge workroom. You pick greywort by the stream, brew a salve and dress the paw.
- **A careless brew still works.** A careful one is a fine salve. Hesper notices.
- **Proof 3 passed on Claude's own testing.** Leanne asked for human checks only where a human is needed (D47).

## At a glance

| | |
|---|---|
| 🧪 **Try the bench alone** | https://unbound-arts-play.netlify.app/?try=bench drops you in front of it. It never touches a real save. |
| ⚗️ **The rules** | `src/core/puzzles/brew.ts`, with proofs that a careful player makes a fine salve and a careless one is never stuck |
| 🖐️ **The screen** | `BrewView` in `src/game/scenes/OverlayScene.ts` |
| ✅ **Tests** | 65 unit tests. The whole story brews by keyboard, the phone run by finger and the corner run by gamepad. |
| 💳 **Credits** | 3 (the bench, the herb and a shelf). 39 of 150 in all. |

## 1. How the bench plays

| | Step | What you do | What can go wrong | What it costs |
|---|---|---|---|---|
| 🌿 | Crush | Press to bring the pestle down. The leaves bruise, then turn to paste. Notches on the mortar count the strokes. | Too many strokes and it goes runny | Only the "fine" mark. It still works. |
| 🥄 | Scrape | Press Look (or tap the pot) when it is a paste | Too early: "still too whole" | Nothing |
| 💧 | Pour | Hold to pour water into the jug. Stop between the two marks. | Over the top mark | Nothing. Tip some back. |
| 🔥 | Warm | Pick low, medium or high heat. Watch green turn gold. Take it off at gold. | Too early: "still green". Too late: browns. | Browning loses the "fine" mark. It still works. |

**Low heat is slow and forgiving** (nearly 4 seconds at gold). **High is quick and tight** (under 1 second). The choice is the player's.

**Every input works:** keys (Space, Q, arrows), mouse, touch (tap the mortar, the pot, hold the jug, tap a heat) and gamepad (A, X, the d pad). The easier setting widens every window.

## 2. Why it is built this way

| | Rule from the design document | How the bench follows it |
|---|---|---|
| 🧰 | A dedicated visual workbench: crush, pour, control temperature, finish | Four steps, each a tool you can see |
| 👀 | Readable tool states | The herb changes in the mortar, the water rises past marks, the liquid changes colour |
| 🕰️ | Generous default timing | Crushing is counted, not timed. Pouring has no penalty. Low heat gives nearly 4 seconds. |
| ♻️ | A mistake gives a weaker result, never a lost ingredient | Runny or brown is a plain salve. Stepping away keeps the herb. |
| 🎯 | Not every action a precision challenge | Only the heat step has any timing. The player picks how tight it is (D35) |

## 3. New in the world

| | What | Where |
|---|---|---|
| 🐾 | The thrum limps after it fetches the lens. It refuses the drain | Everywhere, until its paw is dressed |
| 🌿 | Greywort, with words that change once you know what it is | The stream bank east of the mill path |
| 🏠 | The Waylodge workroom: the bench, a shelf and a recipe card | Through the Waylodge door, once Hesper props it open |
| 🧴 | Greywort salve, used from the Bag | "Dress {thrum}'s paw" |
| 🔎 | Five new discoveries | 29 in all |

## 4. The one human check

The bench is a new mechanic. Whether it feels good is the only thing Claude cannot test. The check is in `docs/PLAYTESTS.md` under **Feel check 1**.

## 5. Part two, step one: Mend gets depth (0.5.0)

Leanne found Mend far too simple (D51). Every fault showed, the tray held exactly the parts needed and turning was the only thinking. Now:

| | New idea | What the player does | What a mistake costs |
|---|---|---|---|
| ⚙️ | **The crank** | Turns it to test. The drive runs slot to slot and stops at the first fault, with a mark and a reason. | Nothing. Turn it as often as you like. |
| 🕳️ | **Hidden wear** | A worn part looks like any other. The crank grinds on it, or taking it out shows it. | Nothing. Worn parts go on the scrap pile. |
| 🧱 | **Parts under parts** | A part drawn in shadow sits under another. Lift the top one off, fix the one below, put the top one back. | Nothing. A sound part comes out the way it went in. |
| 📏 | **Spares that look right** | Same shape, a size too small or too big. The empty slot shows the size it wants, so a careful eye spots them. Otherwise they seat, then slip on the crank. | Nothing. It goes back to the tray. |

| | Mend | What is in it | Turns of the crank, careless but patient |
|---|---|---|---|
| 🏮 | Lantern (the first) | The pane sits under the shutter. A wick stub that is too short. | 1 |
| 💧 | Yard pump | A worn spring under the handle. A spring that is too stiff. | 2 |
| 🔥 | Oven door | A cracked hinge, a worn latch under the handle, a pin that is too short | 2 |
| 🔧 | Sluice lever | A cracked cog, a pin under the arm, a spare cog that is too small | 1 |
| 🔍 | Lens stand (the last) | A worn spring, the lens under its clip, two wrong spares | 5 |

**Proof nobody is stuck:** the content checker plays every Mend as a player who never compares sizes and trusts only the crank, with and without the easier setting, and refuses any it cannot finish. The browser tests play the real screens the same way by mouse, keys, finger and the easier setting.

**Try it:** https://unbound-arts-play.netlify.app/?try=mend starts you at the oven.

## Next steps

- [ ] Leanne tries the bench (about 3 minutes) and answers three questions.
- [x] Mend gets depth (0.5.0).
- [ ] Leanne tries the oven Mend (about 2 minutes) and answers Feel check 2.
- [ ] The same depth for Tune, Grind, Call and Brew, then more remedies, then M1.

## Things to double check

- **Holding to pour on a touch screen** works in the phone test. A real thumb may cover the jug's marks.
- **The thrum's limp** is a small hop every fourth step. It may be too subtle to notice. The lead names it, so nobody is stuck.
- **No new sounds were heard by a person.** The bench reuses the game's measured tones.
