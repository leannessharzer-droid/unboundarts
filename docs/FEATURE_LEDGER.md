# Feature ledger

Every feature in the game has a row here. A feature with no row is not finished. Each row answers four questions: what the player does, what they get for it, what is saved and how it was tested.

**Build:** 0.4.0, M0 part one: the remedy bench. **Date:** 2026-12-02.

**Where the tests are**

- **Unit** means `npm test`: 65 tests of the rules and the content with no screen involved.
- **Bots** means the curious bot players in `test/bot.test.ts`: 300 random players must all reach the end.
- **Laptop run** means `test/e2e/playthrough.mjs`: the whole toy played in real Chrome with real key presses and mouse drags.
- **Phone run** means `test/e2e/phone.mjs`: a Pixel sized touch screen held sideways, no keyboard.
- **Extras** means `test/e2e/extras.mjs`: accidents, saves, gamepad, sound levels and window sizes.
- **Tour** means `test/e2e/tour.mjs`: pictures of set places in the real game, for looking at the art.

## 1. Moving and doing

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🚶 | Walking | Walks with arrows, WASD, a thumb on the screen or a gamepad stick. Slides along walls instead of sticking. | Getting around feels smooth. | Position and facing. | Unit (walls, sliding). Laptop run walks the whole route, asking the game for the way to each thing. Phone run walks by touch stick. Extras walks by simulated gamepad. |
| 🚪 | Ways in and out | Walks at an open door or doorway. No button. | A short fade and the next place: the mill's inside from its door, the yard from the inside. Arriving never lands in a doorway, so nobody bounces back. A barred door is just a wall. | Which place you are in. | Unit (barred until the sluice is mended, then a way in and a way back out). Laptop run walks in and out five times. Bots use every way out. |
| 🎯 | Target and prompt | Walks near a thing. The nearest one in reach, favouring what they face, gets a marker and a prompt naming the action. | Always clear what the Use button will do. | Nothing. | Laptop run checks the prompt before every action. |
| 👀 | Look | Presses Look (or Use when looking is all there is). | A line or two about the thing. The words change as the world changes. | Flags, when a look reveals something. | Unit. Laptop run. |
| 🖐️ | Take | Uses a thing that holds an item. | The item, a notice and often a discovery. | Items and a flag so it cannot be taken twice. | Unit (granted once). Laptop run. Bots. |
| 💬 | Talk | Uses a person. They say different things as the story moves, with several lines for every stage so a second talk is not a repeat. A face sits beside the words. Each line shows whole at once and one press of Space, Enter or E moves on. So does a click or a tap anywhere on the screen. The box names the key. | Leads, lessons and character. | Flags. | Unit (people change what they say). Laptop run presses Space through every conversation and fails if any press is swallowed. Extras (every way to press, a click anywhere, a keyboard that only reports characters, a bounced key cannot skip a line). Phone run taps away from the box. |
| 🔒 | Honest blocks | Tries something they cannot do yet. | A plain line saying what is missing, never silence. | Nothing. | Unit ("says plainly what is missing"). Laptop run (the seized lever, the barred door, the empty hopper, Hesper naming the broken oven). |
| 🙋 | Answers in talk | Picks one of three answers when Hesper asks: how you speak to her, what the thrum is called and what the workshop is called. The question stays up until it is answered. | A voice. Hesper quotes your first answer back at the end. | One flag for each answer. | Unit (choices, names). Laptop run (keys). Phone run (taps, all answers on screen). Extras (a click outside or Escape cannot dismiss it. An answer followed by a lesson only counts once the lesson is done). |
| 🏷️ | Chosen names | Nothing. A name once chosen is used everywhere. | The thrum's name appears in every line about it and on the button that sends it into a gap. The workshop's name is on the sign. | The answer flags. | Unit (names fill in, with a capital at the start of a sentence). Laptop run ("Send Wages in", "Wages goes down the drain", the sign reads Unbound Works). |

## 2. The Arts

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🔧 | Mend (Artifice, D68) | Finds the missing part in the world, then mends with one press. A burst of amber light and it works. | The thing works again. At a high enough Artifice level it comes out fine (a fine lantern burns brighter). | Flags for what was mended and how well. | Browser runs by mouse, keys, pad and finger. Unit tests for quality by level. |
| 🔔 | Tune (Resonance, D68) | Tunes with one press. A burst of teal light and it rings true. | The thing rings true. | Flags for what was tuned. | Browser runs. |
| 🔦 | Reveal (lantern) | Fits the smoked lens to the lantern at the workbench in the mill, then uses the lantern on hidden marks in three places. | Hidden writing appears: the miller's notice, Hesper's ledger and the deed to the mill. | The upgraded lantern and flags for marks read. | Unit (three answers for each power). Laptop run reads all three. |
| 🌾 | Grind | Holds Space, the mouse button or a thumb to open the chute and lets go to ease it. Keeps the flow in the marked band while the bag fills. | Flour, ground by you in your own mill. | A flag. The grain becomes flour. | Unit (5 tests, with a proof that a plain player always finishes). Laptop run chokes the stones on purpose and loses nothing. Phone run by thumb. Extras (mouse, stepping away keeps the grain, the easier setting widens the band). |
| 🎵 | Hum it out | Leaves bread by the gap, steps back and follows the creature's wandering note with the arrows, the slider or the small step buttons. | The thrum walks out of its hole in the world, eats and stays. | A flag and the new verb. | Unit (5 tests, with a proof that a patient player always finishes). Laptop run by keys. Phone run by fingertip with no flinch. Extras (a sudden jump makes it flinch back a little, stepping away leaves the bread). |
| 🐾 | Send it in | Walks up to a gap that shows green and sends the thrum in. | It runs to the gap, vanishes, rummages and comes back with something: the lens, Hesper's ring or a dead moth. | Flags for each gap. Items. | Unit. Laptop run (all three gaps). Phone run. |
| ⚗️ | Brew (remedy bench) | Crushes greywort to a paste, scrapes it into the pot, pours water to the marks, picks a heat and takes it off at gold. Keys, mouse, touch and gamepad. | A salve. A careful brew is a fine one: a discovery and a different word from Hesper. A careless one still works. Nothing is ever lost. | The salve, a flag for made and one for fine. | Unit (5 tests, with proofs that a careful player makes a fine salve and a careless one is never stuck). Laptop run by keys. Phone run by finger. Extras by gamepad. |
| 🃏 | Unlock card | Learns an Art, gains a friend or gets a new tool function. | A card that answers three questions: what you can do now, where it might work and what comes next. It also lists known places worth a return trip. The friend card shows the friend. | The Art and its verbs. | Unit (granted exactly once). Laptop run checks all four cards. Phone run checks the cards fit a small screen. |
| ✨ | Senses | Nothing. Senses are always on once learned. | Broken workings glint amber. Things with a note ring teal, even through a roof. Gaps your friend can enter show green. Lantern marks glow violet. A mark hidden under the mill floor leaks violet up through the hatch until it is read. | Nothing extra. Senses follow from what you know. | Unit ("Senses are always on and follow the world", "violet leaks up through the hatch"). Laptop run. Screenshots reviewed from all three runs. |

## 3. The world answering back

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🔗 | One chain | Follows what they want next. | Every reward is the key to the next want: a mill, flour, bread, a lesson, a friend, a lens, a deed. No reward is only decoration. | Flags and items. | Unit ("the chain"). Laptop run plays it in order. Bots prove any order of trying things still reaches the end. |
| 🏚️ | The mill becomes yours | Mends the sluice, grinds, fits the lens at the bench and reads the deed. | The wheel turns, the door stands open, the stones turn, the bench keeps its lens stand and a sign with the name you chose painted on it hangs over the door. | Flags. | Laptop run checks each change by the picture shown. Tour. |
| 🦝 | The thief | Lifts the lantern off the crate. | A thrum darts out, takes the lens and vanishes into a gap in the wall. Two eyes watch from the gap afterward and follow you. | One flag. | Laptop run checks it is seen and not only described. |
| 🍞 | Bread | Brings flour to Hesper once her oven shuts and her pump runs. | Two loaves. The oven stays lit and smoking for the rest of the game. One loaf pays Tam, one tempts the thrum. | A flag and items. | Unit. Laptop run. |
| 🐾 | A cut paw | Sends the thrum for the lens. | It comes back with glass in its paw and limps. It refuses the drain until the paw is dressed with salve from the Bag. | Flags. | Unit ("a cut paw keeps the thrum out of the drain"). Laptop run. |
| 🏠 | The Waylodge workroom | Talks to Hesper about the paw, then walks in through the Waylodge door. | A room with the remedy bench, a shelf and a recipe card that spells out the steps. | Which place you are in. | Laptop run. Phone run. Tour. |
| 🧪 | A link to try one thing | Opens the play link with `?try=bench`. | Starts in front of the bench at the right point in the story. Never saves. | Nothing. | Checked in Chrome: lands in the workroom, writes no save. |
| 🐕 | A friend who follows | Nothing. After it is called out, the thrum follows. | It trots beside your path, runs ahead to any gap it can enter and waits there. | Nothing extra. It follows from one flag, so it is there after a reload. | Laptop run (follows, waits at gaps, still there after a reload, gone in a new game). |
| 💧 | The mill wakes | Mends the sluice lever. | The lever stands up, water runs the length of the race tile by tile, the wheel starts turning and throws spray, the door swings open and a stranger arrives in the yard. | One flag. Everything else follows from it. | Unit (door shut until mended). Laptop run checks the race filled to its end, the wheel frames change and the door shows open. |
| 🏠 | Inside the mill | Walks in through the open door. | A room of its own: plank floor, stone walls, a window with daylight, the stones, the sack, your bench, a crate and barrels. | Which place you are in. | Unit (everything inside can be reached from the door). Laptop run. Tour. |
| 🕳️ | The cellar | Tunes the millstone, then climbs down the hatch. | A small dark room of earth and old stone. The ladder brings you back up inside the mill. | Which place you are in. | Laptop run (down and back up, twice). Tour. |
| 🌙 | Dark and light | Carries the lantern indoors and underground. | A pool of light around the player. | Nothing extra. | Screenshots reviewed. |
| 🏷️ | Names that move aside | Stands in front of a thing. | Its name slides above it instead of sitting on top of the player. Where things stand side by side, only the one about to be used shows its name. | Nothing. | Screenshots reviewed at laptop and phone size. |
| 🧍 | People and the player as pixel art | Walks around. | Hesper, Tam and the player are drawn sprites. The player walks in four directions. People turn to look at you when you are close. Everything sorts by where it stands, so you can walk behind and in front of things. | Nothing. | Unit (art exists for every sprite and face the content names). Screenshots reviewed. |
| 🌍 | The world as pixel art | Walks around. | Grass, path, flagstones, water, plank floor and earth, blending at every edge. Trees, the mill, the Waylodge and every thing drawn. | Nothing. | Unit (a picture for every thing in every state and for all scenery; the bake matches its sources). Laptop run checks pictures by name at each step. Tour. |
| 🔁 | Changed looks | Changes the world. | Things show what happened to them: the oven broken, shut, then lit and smoking. The crate bare once the lantern is gone. The heap picked over. The sack open. The lever loose, then upright. Marks turned to violet letters. Hesper's ledger with violet lines. | Nothing extra. Looks follow from flags. | Laptop run checks each one by the picture shown. |
| 🔥 | Things that move | Watches. | The wheel turns, water glints on the stream and runs down the race, the oven fire flickers and smokes, the pump runs into its trough, flour hangs over the turning stones, the tuned chime glints, eyes in a gap follow you and a coin glints in the drain until it is taken. | Nothing. | Laptop run (the wheel shows different frames a moment apart). Tour. |

## 4. Never lost

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🧭 | Leads | Reads the one line at the top left. | Always one gentle pointer to something worth doing. It moves on by itself. | Nothing extra. | Unit. Laptop run checks the lead at each stage. |
| 💡 | Hints | Opens the Menu and asks for a hint, then a bigger one, then the answer. | Help in three strengths, only when asked. | How many hints were used (for the play log). | Unit. Laptop run. |
| 📍 | Worth a return trip | Opens Discoveries. | A list of known places where something now answers to what you know. It never names things you have not seen. | Which things you have seen. | Unit ("the tracker only points at things the player has seen"). Laptop run. |
| 🔎 | Discoveries | Finds things. | A notice for each, three sizes, 24 in the toy. All of them can be found in one play. | The list, in the order found. | Unit (never handed out twice). Bots (every discovery findable). Laptop run finds all 24. |

## 5. Menus and saving

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🎒 | Bag | Opens it with B or the tab. | What you carry, what each thing is and a button when two things can be joined. | Items. | Laptop run. Phone run. |
| 📖 | Arts | Opens it with K or the tab. | Each Art, its Sense, what you have learned and what is still ahead. Parts not in the toy say so. | Arts and verbs. | Laptop run. Phone run. |
| ⚙️ | Menu | Opens it with M, Esc or the tab. A click outside any menu closes it. | Hints, play log, volume, the easier setting, save tools and controls. | Volume and the easier setting, kept apart from the save. | Laptop run. Phone run (fits and scrolls). Extras. |
| 💾 | Saving | Nothing. The game saves by itself half a second after anything changes and when the page is hidden or closed. | Close the tab any time and carry on later. A save from the first toy is left alone and never opened by this one. | Everything in the tables above. | Unit (5 tests). Bots (save and load at any point changes nothing). Laptop run reloads the page and continues. Extras (the old save is not offered). |
| 📤 | Copy and load a save | Copies the save as text from the Menu. Pastes one in to load it. | A save can be moved between devices or kept as a backup. A broken save is refused with a reason and nothing is lost. | Not applicable. | Extras (copy, start over, bad paste, good paste). |
| 🔁 | Start over | Chooses it in the Menu and confirms. On the title screen, New game asks twice when a save exists. | A clean new game. No way to wipe a save with one slip. | The old save is replaced. | Laptop run (both routes). Extras. |
| ⛶ | Full screen | Presses "Full screen on or off" in the Menu. On a phone it happens by itself on the first tap. | More room. On a phone the screen also holds sideways when the browser allows it. | Nothing. | Phone run (full screen after the first tap). Extras (the button never breaks play, allowed or not). |
| 🪶 | Easier hands on work | Ticks it in the Menu. | Parts turn themselves the right way and snap from further away. Notes are easier to hold. The good band for grinding is wider and the thrum is easier to please. | The setting. | Unit (assist proofs). Extras (parts dropped nearby and unturned still seat, the grinding band is wider). |
| 📝 | Play log and end card | Finishes the toy, answers six quick questions about how it looked and ran (Playtest 3) and presses Copy. Nothing is outlined when the card opens, so nothing looks picked until it is. A picked answer is filled and ticked. A blank question is pointed out before the log is copied. | Text to paste to Claude: answers, minutes played, hints used, how soon each new power was first used and on how many things, how long each hands on screen took and which answers were picked in talk. A blank answer is written as "No answer". | The log, inside the save. | Unit (first use of each power). Laptop run reads the copied text line by line. Phone run (card fits and scrolls by finger). Extras (no outline at open, blank marked, second press sends it with the gap named). |

## 6. Devices

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| ⌨️ | Keyboard and mouse | Plays with keys. Uses the mouse for menus and hands on work. | Everything is reachable both ways. | Nothing. | Laptop run. Extras (Space after a mouse click does one thing only). |
| 📱 | Touch | Thumb stick on the left, Use and Look buttons on the right, taps for everything else. | The whole toy plays on a phone held sideways. Held upright, it asks to be turned. | Nothing. | Phone run. |
| 🎮 | Gamepad | Stick and buttons. | Walks, uses, opens and closes menus. | Nothing. | Extras, with a simulated gamepad only. No real gamepad has been tried. The help line on the grinding screen names the keyboard, not the gamepad. |
| 🔊 | Sound | Hears soft tones for actions, a latch when a door is used, a hum from things with a note, a rumble near whatever is turning (the wheel outside, the stones inside), the stones while grinding, the thrum's note and its small claws. | Feedback for every action. Tune and humming can be done by ear. | Volume. | Extras renders every sound through the game's own code and measures it: all can be heard, none clip, the big moment is louder than a menu tick. Nobody has listened to it yet. |
| 🖥️ | Any window size | Resizes the window or turns the phone. | The picture keeps its shape and fills the window one way. | Nothing. | Extras (four sizes). |

## 7. M1: the vertical slice

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 📈 | Skill levels (D68) | Uses any Art. Doing counts more than looking; something new counts double. | "Artifice rose to level 3", a level and a bar per Art in the Arts panel, fine work at higher levels. | Experience per Art; older saves get credit for what they did. | Unit (6 tests). Extras browser run checks the notice and the bar. |
| ⭐ | Level 3 powers: Tinker, Listen, Coax (D73) | Reach level 3 in Artifice, Resonance or Botany. | An unlock card for each, a new Sense colour on the things it works on, 8 new discoveries. | Learned nodes, powers, flags. | Unit tests for the milestone, Tinker only on mended things, regrowth and Coax. 20 bot players find all 8 discoveries every time. |
| 🦋 | Wickmoths, Smudge, bright oil, salves in fights (D74) | Tinker the mill lever, then go down to the cellar. `?try=moths` drops you there. | Pale moths with a red dart line, a grey smoke cloud, hearts, Step closer to flare, wick dust. | Moths cleared, wick dust, bright lantern, smudge bundles. | 7 swarm unit tests, bench recipe test, bots clear the moths both ways. Browser run: a sting, smoke, flares to clear, a salve heals, knocked out keeps everything. |
| 🧪 | Playtest mode (D75) | `?playtest` on any link. | Question cards that pause the game, a Note to Claude button, a "Sent to Claude" notice. | Answered questions on the device; answers and notes online. | Browser run: hidden without its link, a note pauses the game and typing never moves the player, three questions in turn after the moths, no repeats after reload, fits an upright phone. |
| ✨ | Fight moves seen and named (D76) | Any moth fight. | Hum rings, a smudge arc and puff, a flare burst, moths flying off, dizzy stars, a fight line, a first time how to. | Whether the how to was shown. | Moth browser run plus screenshots of each move. |
| 🎛️ | Fight bar, waves, Wick Mother (D77) | Any fight. | Hum, Smudge, Flare, Salve buttons with counts, a glow and a cool down bar; wave lines; a big gold moth with two pips. | Nothing new. | 12 swarm unit tests (waves, two darters, the Mother, hum cool down). Browser run fights all three waves with the bar. |
| 💠 | Mana, sparks, the hum circle, Smudge as a shield (D78) | Any moth fight; sparks at the still bench. | A blue mana bar with numbers, costs on the buttons, a teal circle round the player, smoke round the player, darts fizzling. | Sparks in the Bag. | Swarm unit tests (shield, circle, the Mother's brood, mana from levels), bench test, moth browser run. |
| 🧪 | Throwing and Firebolt (D80) | Any moth fight. Puffballs grow on the cellar floor; moths drop wick ends. | A Throw button showing what you will throw with a count, Swap, Firebolt with a cost and cool down, an arc and a fire or spore burst, a ring on the target, glowing pickups on the floor. | Puffballs, wick ends and sparks in the Bag. | 16 swarm unit tests (spores, fire scatters, drops, aiming, slower darts). Browser run: pick up a puffball, swap, spores make moths dizzy, Firebolt costs 4 mana and cools down, every wave cleared by throwing sparks. |
| 📱 | Tap to walk and upright play (D69) | Any touch screen. | A ring where you tapped, the walk there, "Talk Hesper" above your thumb when upright, the view turning with the phone. | Nothing saved: it is how you move. | Phone browser run: walks by tapping, taps a person twice to talk, turns upright mid game, plays a new game upright with panels on screen, turns back. |
| 🕹️ | Thumb stick and walking setting (D70) | Any touch screen. | A ring and knob under the thumb while sliding; Both, Tap only and Stick only in the Menu. | The choice, on the device. | Phone browser run: the stick walks and goes on lift, stick only ignores taps, tap only shows no stick, the choice is kept. |
| 🎯 | Fixed pad (D72) | Menu: Tap and pad. | A faint pad in the corner, the knob leaning where you press. | The choice, on the device. | Phone browser run: pressing the pad walks, the pad never moves, a tap elsewhere still walks. |

| | Feature | What the player does | The reward | What gets saved | How it was tested |
|---|---|---|---|---|---|
| 🌳 | Art trees learned from facts | Uses an Art, hears a teacher or finds a clue. | A node lights up in the Arts panel, with the ways in shown. Perks change how a screen plays. | Learned nodes and what was used on what. | Unit (resolver tree tests). Bots. Every browser run checks nodes. |
| 🌿 | Botany and grafting | Takes a cutting and grafts it onto a living root. | The root changes for good: a lamp hedge, a thorn hedge, then both. | Flags per root. | Wood browser run. |
| 🏮 | The lantern wakes | Feeds it glowcap and sings its two notes at the Waylodge hearth. | It talks, remarks on places and offers a perk. | Flags and the perk chosen. | Wood browser run. |
| 🐗 | The Thornback | Reads its warning line, steps aside, hums its note or lures it into thorns, then flares or treats it. | The Hollow opens, and the burrow under it. Losing costs nothing. | How it ended. | Unit (6 tests). Wood browser run, both endings. |
| 🏛️ | The Seedvault | Climbs down the burrow, mends the press, tunes the bell, reveals a drawer. | Sunbarley seed and the plaque's clue. | Flags. | Vault browser run. |
| 🌾 | The common field | Sows the seed, keeps the frost off with a lamp hedge, comes back later. | A gold field, then a miller, bread and a market that stay. | Flags, and things that grew while away (D61). | Unit (growth test). Bots. Vault browser run. |
| 🧑‍🤝‍🧑 | New people | Talks to Corin, Pell and Ivy. | Bread, greywort for free, moth lore and a memory of how the Hollow ended. | Talk flags. | Vault browser run (Corin, Pell, Ivy). |

## Not in the toy

These are planned and deliberately absent. The master plan says when each arrives.

| | Missing | Why it is missing | When |
|---|---|---|---|
| 🎵 | Music and recorded sound | No sound source has been tested. The toy has no music and no background sound, which is a known reason it can feel cold. | Before M1 |
| 🫁 | People who breathe and gesture | The generated idle animation came out a different size from the standing pose, so it was left out. People bob a little instead. | M0 |
| ⚔️ | More creatures, professions, crafting, the other Arts | One fight is in (the Thornback). The rest come after M1. | M2 onward |
| 🗺️ | A world map and travel | One place does not need one. | M0 |
| 🌍 | Other languages | The words are ready for it. No translation exists. | Later |
