# Feature ledger

Every feature in the game has a row here. A feature with no row is not finished. Each row answers four questions: what the player does, what they get for it, what is saved and how it was tested.

**Build:** 0.1.2, Proof 1, the mill toy. **Date:** 2026-12-02.

**Where the tests are**

- **Unit** means `npm test`: 36 tests of the rules with no screen involved.
- **Bots** means the curious bot players in `test/bot.test.ts`: 300 random players must all reach the end.
- **Laptop run** means `test/e2e/playthrough.mjs`: the whole toy played in real Chrome with real key presses and mouse drags.
- **Phone run** means `test/e2e/phone.mjs`: a Pixel sized touch screen held sideways, no keyboard.
- **Extras** means `test/e2e/extras.mjs`: accidents, saves, gamepad, sound levels and window sizes.

## 1. Moving and doing

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🚶 | Walking | Walks with arrows, WASD, a thumb on the screen or a gamepad stick. Slides along walls instead of sticking. | Getting around feels smooth. | Position and facing. | Unit (walls, sliding). Laptop run walks the whole route. Phone run walks by touch stick. Extras walks by simulated gamepad. |
| 🎯 | Target and prompt | Walks near a thing. The nearest one in reach, favouring what they face, gets a marker and a prompt naming the action. | Always clear what the Use button will do. | Nothing. | Laptop run checks the prompt before every action. |
| 👀 | Look | Presses Look (or Use when looking is all there is). | A line or two about the thing. The words change as the world changes. | Flags, when a look reveals something. | Unit. Laptop run. |
| 🖐️ | Take | Uses a thing that holds an item. | The item, a notice and often a discovery. | Items and a flag so it cannot be taken twice. | Unit (granted once). Laptop run. Bots. |
| 💬 | Talk | Uses a person. They say different things as the story moves. Each line shows whole at once and one press of Space, Enter or E moves on. So does a click or a tap anywhere on the screen. The box names the key. | Leads, lessons and character. | Flags. | Unit (people change what they say). Laptop run presses Space through every conversation and fails if any press is swallowed. Extras (every way to press, a click anywhere, a keyboard that only reports characters, a bounced key cannot skip a line). Phone run taps away from the box. |
| 🔒 | Honest blocks | Tries something they cannot do yet. | A plain line saying what is missing, never silence. | Nothing. | Unit ("says plainly what is missing"). Laptop run (the seized lever, the barred door). |

## 2. The Arts

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🔧 | Mend (Artifice) | Pulls out cracked parts, turns parts by clicking or tapping them and drags each to where it fits. Also works with keys alone. A wrong try costs nothing and says why. | The thing works again and the world changes: the pump runs, the sluice opens. | Flags for what was mended. Parts used are removed from the Bag. | Unit (5 tests, every puzzle proven solvable). Laptop run by mouse and by keys. Phone run by finger. Extras (wrong try, stepping away). |
| 🔔 | Tune (Resonance) | Slides a note until two waves sit together and the wobble stops, then holds. Works by dragging, holding arrows, small step buttons or the mouse wheel. On touch the note window is half as wide again, because a fingertip is blunter than a pointer. | The thing rings true: the chime sounds, the mill floor opens. | Flags for what was tuned. | Unit (4 tests). Laptop run by mouse and by keys. Phone run by finger and step buttons. |
| 🔦 | Reveal (lantern) | Fits the smoked lens to the lantern from the Bag, then uses the lantern on hidden marks. | Hidden writing appears. The last mark ends the toy. | The upgraded lantern and flags for marks read. | Unit (lens fitted from the Bag). Laptop run. |
| 🃏 | Unlock card | Learns an Art or a new tool function. | A card that answers three questions: what you can do now, where it might work and what comes next. It also lists known places worth a return trip. | The Art and its verbs. | Unit (granted exactly once). Laptop run checks each card. Phone run checks the card fits a small screen. |
| ✨ | Senses | Nothing. Senses are always on once learned. | Broken workings glint amber. Things with a note ring teal, even through a roof. Lantern marks glow violet. | Nothing extra. Senses follow from what you know. | Unit ("Senses are always on and follow the world"). Screenshots reviewed from all three runs. |

## 3. The world answering back

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🏚️ | The mill in three layers | Visits the mill before any Art, after Mend and after Tune. | The same place offers something new each time: first a lantern and scrap, then the sluice and the way in, then the stone and the cellar. | Flags. | Laptop run plays all three visits in order. Bots prove any order of trying things still reaches the end. |
| 💧 | The mill wakes | Mends the sluice lever. | Water runs down the race, the wheel turns, the door bar drops and a stranger arrives in the yard. | One flag. Everything else follows from it. | Unit (door shut until mended). Laptop run. |
| 🕳️ | The cellar | Tunes the millstone, then climbs down the hatch. | A second small map in the dark. | Which map you are on. | Laptop run (down and back up). |
| 🌙 | Dark and light | Carries the lantern indoors and underground. | A pool of light around the player. | Nothing extra. | Screenshots reviewed. |
| 🏷️ | Names that move aside | Stands in front of a thing. | Its name slides above it instead of sitting on top of the player. | Nothing. | Screenshots reviewed at laptop and phone size. |

## 4. Never lost

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🧭 | Leads | Reads the one line at the top left. | Always one gentle pointer to something worth doing. It moves on by itself. | Nothing extra. | Unit. Laptop run checks the lead at each stage. |
| 💡 | Hints | Opens the Menu and asks for a hint, then a bigger one, then the answer. | Help in three strengths, only when asked. | How many hints were used (for the play log). | Unit. Laptop run. |
| 📍 | Worth a return trip | Opens Discoveries. | A list of known places where something now answers to what you know. It never names things you have not seen. | Which things you have seen. | Unit ("the tracker only points at things the player has seen"). Laptop run. |
| 🔎 | Discoveries | Finds things. | A notice for each, three sizes, 16 in the toy. All of them can be found in one play. | The list, in the order found. | Unit (never handed out twice). Bots (every discovery findable). Laptop run finds all 16. |

## 5. Menus and saving

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🎒 | Bag | Opens it with B or the tab. | What you carry, what each thing is and a button when two things can be joined. | Items. | Laptop run. Phone run. |
| 📖 | Arts | Opens it with K or the tab. | Each Art, its Sense, what you have learned and what is still ahead. Parts not in the toy say so. | Arts and verbs. | Laptop run. Phone run. |
| ⚙️ | Menu | Opens it with M, Esc or the tab. A click outside any menu closes it. | Hints, play log, volume, the easier setting, save tools and controls. | Volume and the easier setting, kept apart from the save. | Laptop run. Phone run (fits and scrolls). Extras. |
| 💾 | Saving | Nothing. The game saves by itself half a second after anything changes and when the page is hidden or closed. | Close the tab any time and carry on later. | Everything in the tables above. | Unit (5 tests). Bots (save and load at any point changes nothing). Laptop run reloads the page and continues. |
| 📤 | Copy and load a save | Copies the save as text from the Menu. Pastes one in to load it. | A save can be moved between devices or kept as a backup. A broken save is refused with a reason and nothing is lost. | Not applicable. | Extras (copy, start over, bad paste, good paste). |
| 🔁 | Start over | Chooses it in the Menu and confirms. On the title screen, New game asks twice when a save exists. | A clean new game. No way to wipe a save with one slip. | The old save is replaced. | Laptop run (both routes). Extras. |
| ⛶ | Full screen | Presses "Full screen on or off" in the Menu. On a phone it happens by itself on the first tap. | More room. On a phone the screen also holds sideways when the browser allows it. | Nothing. | Phone run (full screen after the first tap). Extras (the button never breaks play, allowed or not). |
| 🪶 | Easier hands on work | Ticks it in the Menu. | Parts turn themselves the right way and snap from further away. Notes are easier to hold. | The setting. | Unit (assist proofs). Extras (parts dropped nearby and unturned still seat). |
| 📝 | Play log and end card | Finishes the toy, answers five quick questions and presses Copy. | Text to paste to Claude: answers, minutes played, hints used and how fast they ran back to the mill after each Art. | The log, inside the save. | Unit (run back timing). Laptop run reads the copied text. Phone run (card fits and scrolls by finger). |

## 6. Devices

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| ⌨️ | Keyboard and mouse | Plays with keys. Uses the mouse for menus and hands on work. | Everything is reachable both ways. | Nothing. | Laptop run. Extras (Space after a mouse click does one thing only). |
| 📱 | Touch | Thumb stick on the left, Use and Look buttons on the right, taps for everything else. | The whole toy plays on a phone held sideways. Held upright, it asks to be turned. | Nothing. | Phone run. |
| 🎮 | Gamepad | Stick and buttons. | Walks, uses, opens and closes menus. | Nothing. | Extras, with a simulated gamepad only. No real gamepad has been tried. |
| 🔊 | Sound | Hears soft tones for actions, a hum from things with a note and a rumble once the mill runs. | Feedback for every action. Tune can be done by ear. | Volume. | Extras renders every sound through the game's own code and measures it: all can be heard, none clip, the big moment is louder than a menu tick. Nobody has listened to it yet. |
| 🖥️ | Any window size | Resizes the window or turns the phone. | The picture keeps its shape and fills the window one way. | Nothing. | Extras (four sizes). |

## Not in the toy

These are planned and deliberately absent. The master plan says when each arrives.

| | Missing | Why it is missing | When |
|---|---|---|---|
| 🎨 | Real art | The style has not passed its test yet. | Proof 2, then M0 |
| 🎵 | Music and recorded sound | No sound source has been tested. | Before M1 |
| ⚔️ | Combat, creatures, professions, crafting, the other ten Arts | The toy asks one question only. | M0 onward |
| 🗺️ | A world map and travel | One place does not need one. | M0 |
| 🌍 | Other languages | The words are ready for it. No translation exists. | Later |
