# Decision log

Every choice here would be costly to undo later. Each row says what was decided, why and what it would take to change course. Newest at the bottom. The full reasoning for the early ones is in the master plan.

**Labels:** ✅ Confirmed by a test or by Leanne. 💡 Proposed and still open to change.

| # | Date | Decision | Why | Changing it later | Label |
|---|---|---|---|---|---|
| D01 | 2026-12-01 | Browser game first. Desktop and Android versions come later from the same code. | Leanne plays on a laptop with built in graphics and on a Pixel phone. A link is the easiest thing to open on both. | Cheap. The same build can be wrapped for desktop or Android. | 💡 |
| D02 | 2026-12-01 | Phaser 4 with TypeScript and Vite. | Claude built, tested and took screenshots of a Phaser 4 project without help. The toy now runs on it start to finish. | Costly after M0. The rules layer has no Phaser in it, which keeps the door open. | ✅ |
| D03 | 2026-12-01 | Four layers: content, core, presentation and tools. Core has no graphics in it. | Rules that do not touch the screen can be tested thousands of times a second by bot players. | Very costly. This is the spine. | ✅ |
| D04 | 2026-12-01 | Senses, verbs and tags. Things carry tags. Arts teach verbs and Senses. Rules join a verb to a tag. | One new verb reaches every tagged thing in the world at once, including places already visited. This is how hundreds of discoveries stay connected. | Very costly. All content is written this way. | ✅ |
| D05 | 2026-12-01 | Content is data in JSON files. A validator refuses to load anything broken. | Adding the two hundredth discovery should be typing, not programming. The validator catches dead ends before a player can. | Costly. A level editor could be added on top without changing the format. | ✅ |
| D06 | 2026-12-01 | Save files store facts only (flags, items, what you know, where you stand). Each has a version number and old saves are upgraded on load. | Saves stay small and survive updates. A fact like "the sluice is mended" outlives any redesign of the sluice. | Costly. Every old save in `test/fixtures` must keep loading. | ✅ |
| D07 | 2026-12-01 | Stage 0 is three cheap proofs before the real build: fun, art and pipeline. | The stress test found that fun and art were the two unproven bets. Prove them before spending months. | Cheap. It is a schedule, not code. | ✅ |
| D08 | 2026-12-02 | The toy is the first room of the real game, built on the real foundation. | A throwaway toy proves nothing about the real code. Every system in the toy carries forward. | Not applicable. | ✅ |
| D09 | 2026-12-02 | The picture is 640 by 360 game pixels with 32 pixel tiles, scaled to fit any screen at 16 by 9. | Matches the art plan. Fits a phone held sideways and a laptop with room for crisp text. | Costly once art is made at this size. | 💡 |
| D10 | 2026-12-02 | All words on screen are web page text laid over the game, not drawn inside it. | Sharp at every size, easy to restyle and readable by assistive tools. Menus work the same with keys, touch and gamepad. | Medium. The game talks to the interface through one small list of calls. | ✅ |
| D11 | 2026-12-02 | Input is defined as actions (use, look, bag and so on), not keys. Keyboard, touch and gamepad all feed the same actions. | Adding a device or letting players change keys later touches one file. | Cheap. | ✅ |
| D12 | 2026-12-02 | Every word the player reads lives in one strings file and is looked up by key. | One place to edit tone and spelling. A French version later is a second file, not a rewrite. | Costly if skipped, cheap now. | ✅ |
| D13 | 2026-12-02 | Sound in the toy is made from simple tones in code. No sound files yet. | Resonance needs true pitch, which code gives exactly. It also avoids choosing a sound source before one has been tested. | Cheap. Sounds are played by name, so real recordings can replace them one at a time. | 💡 |
| D14 | 2026-12-02 | Grey box shapes drawn in code until the art test (Proof 2) passes. | Art credits are limited and the style is not locked. Shapes prove the play first. | Cheap. Each thing has a named look that a sprite can replace. | ✅ |
| D15 | 2026-12-02 | No tracking of any kind. The play log stays on the player's device and only leaves if they copy and paste it. | Privacy. There is also no outside service to depend on. | Cheap. | ✅ |
| D16 | 2026-12-02 | An "Easier hands on work" setting exists from the first build. | Hands on interactions must never lock anyone out of the story. | Cheap. Each interaction reads one setting. | ✅ |
| D17 | 2026-12-02 | Three kinds of proof before any stage ships: unit tests, bot players and playthroughs in a real browser at laptop and phone size. | Bots prove there are no dead ends. The browser runs catch what bots cannot see, like a button hidden under another. | Cheap to keep, costly to skip. | ✅ |
| D18 | 2026-12-02 | `main` holds approved stages only. Each stage is built on its own branch. | Leanne can always open the last version she said yes to. | Cheap. | ✅ |
| D19 | 2026-12-02 | Play links are hosted on Netlify at `unbound-arts-play.netlify.app`. Search engines are asked to stay away. | Netlify is already part of Leanne's setup. Anyone with the link can open it, so the link is the only lock. | Cheap. The built game is a folder of plain files that any host can serve. | 💡 |
| D20 | 2026-12-02 | Dialogue shows each line whole at once. One press moves on. Space is the key shown on screen, with E, Enter and a click or tap anywhere doing the same. A click outside a menu closes it. Cards that must be read (a new Art, the end card) only close from their own button. | Leanne's first playtest: a press while a line was still typing only finished the line, which looked like the key not working. | Cheap. A typing effect could return, but only if a press still always moves on. | ✅ |
| D21 | 2026-12-02 | Every playtest request comes with exact questions, answer choices and what each answer decides. | Leanne asked for it. An open "what did you think" is work for her and gives weak answers. | Cheap. | ✅ |
| D22 | 2026-12-02 | Proof 1 did not pass. The art test is on hold and the toy is rebuilt as Proof 1B before anything else. | Leanne answered No to wanting to go back after either Art and No to the mill feeling like a different place. She named three missing things: a reason to care, something new to do and a payoff she could feel. | Not applicable. This is the plan working as intended: a cheap proof failed before an expensive build. | ✅ |
| D23 | 2026-12-02 | A return visit must offer a new kind of activity and leave a change the player can use. Another round of a hands on screen she has already done does not count as a discovery. | Her design document says a discovery must let the player do something fundamentally different. The first toy sent her back to the mill for the same two screens. | Costly to ignore. This is now a rule for all content. | ✅ |

## Still open

| # | Question | When it must be settled |
|---|---|---|
| O1 | Which art style passes the hardest four test? If none does, which fallback do we take? | Proof 2 |
| O2 | Where do sound effects and music come from? ElevenLabs and Krea are connected but untested for this. | Before M1 |
| O3 | Are the names (The Unbound Arts, Alderreach, Waylodge) free to use? No trademark check has been done. | Before anything public |
| O4 | Should the play link be locked with a password? | Leanne's call |
