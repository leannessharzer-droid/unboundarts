**The Unbound Arts**

Master plan for building the game from scratch

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p>📅 <strong>Date:</strong> December 1, 2026 👤 <strong>For:</strong> Leanne 🏷️ <strong>Studio:</strong> Oakroot Studio 📌 <strong>Version:</strong> 1.1</p>
<p>🚦 <strong>Status:</strong> proposed. No game code is written yet. Waiting on your go.</p>
<p>🔪 <strong>Version 1.1:</strong> hardened by the Ruthless Critic and Reverse Engineer prompts. Section 12 lists every change.</p></td>
</tr>
</tbody>
</table>

# **⚡ The short version**

- **Build it as a browser game.** TypeScript and Phaser 4 with all content stored as data. It runs on your laptop and your phone. I proved today that I can build, test and screenshot it myself.

- **One idea ties the game together: you are Unbound.** Guild members swear to one Art and lose sight of the rest. You never swore, so you can learn them all.

- **Discovery is a machine, not a hope.** Every Art adds a new sense, new verbs and a new activity. Everything in the world carries hidden tags, so each new verb reaches far.

- **Nothing in the vision gets cut. Only the order is staged.** Three cheap proofs, then the slice, then Chapter One: a finished first region. Every stage must pass my tests and your playtest.

# **📊 At a glance**

|                                                                                                                                                                                                       |
|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **How to read the labels:** ✅ Confirmed comes from your design doc or from a test I ran today. 💡 Proposed is my recommendation and yours to change. 📏 Estimate is a number to test, not a promise. |

|     | **Topic**         | **The pick**                                                          | **Label**       |
|-----|-------------------|-----------------------------------------------------------------------|-----------------|
| 🖥️  | Platform          | Browser first. Desktop and Android versions later from the same code. | 💡 Proposed     |
| ⚙️  | Engine            | Phaser 4.2.1 with TypeScript and Vite                                 | ✅ Tested today |
| 🎨  | Art               | PixelLab pixel art held to a locked style bible. 32 pixel tiles.      | 💡 Proposed     |
| 🌿  | Concept           | The Unbound and the Binding. Twelve Arts plus hidden Lost Arts.       | 💡 Proposed     |
| 🔁  | Discovery         | Senses, verbs and tags. Four rings of new kinds of discovery.         | 💡 Proposed     |
| 📦  | Content           | Region packs made of data. New content needs no engine changes.       | 💡 Proposed     |
| 🎯  | First target      | The M1 slice: 45 to 90 minutes of play                                | ✅ Your doc     |
| 📕  | First finish line | Chapter One: Alderreach. A finished first region with an ending.      | 💡 Proposed     |
| 📏  | Full game size    | 60 to 80 hours. Over 1,000 discoveries of all sizes.                  | 📏 Estimate     |

# **1. 🧪 What I can really do (tested today)**

You asked for a plan based on my actual abilities. So I ran the whole loop on a throwaway test project before writing this.

|     | **Test**                                                                          | **Result**                                                         |
|-----|-----------------------------------------------------------------------------------|--------------------------------------------------------------------|
| 📥  | Install Phaser 4.2.1, Vite, TypeScript and Vitest                                 | Worked in about 13 seconds                                         |
| 🧠  | Run game rules with no graphics and test them                                     | 3 of 3 tests passed, including save and load                       |
| 🏗️  | Build the game for the web                                                        | Built in under 1 second. About 377 KB to download once compressed. |
| 👀  | Open it in real Chrome at laptop and phone sizes. Take screenshots. Look at them. | Worked at both sizes with WebGL graphics                           |
| 🎨  | Check your PixelLab account                                                       | Active. 1,959 of 2,000 generations left. Resets December 28, 2026. |
| 🔇  | Check PixelLab sound and music                                                    | Locked on your current tier. Sound needs another source.           |

## **Where my limits are**

- **I cannot feel the game.** I can read screenshots. I cannot play in real time. Timing and fun need human hands.

- **I cannot hear.** Sound needs your ears.

- **I start each chat fresh.** The code must live in a Git repository. Plans and decisions must live in this project.

- **I am not a human pixel artist.** Art comes through PixelLab and your approval.

|     | **Who** | **Owns**                                                                                                            |
|-----|---------|---------------------------------------------------------------------------------------------------------------------|
| 🤖  | Me      | Code, tests, saves, reachability, pacing math, the build pipeline and the documentation                             |
| 👑  | You     | Whether it is fun, how the controls feel, whether the art and sound are right, creative direction and the final say |

# **2. 🌿 The game concept**

## **2.1 The premise: the Unbound and the Binding 💡**

In Veyr, magic is trade work. Each trade is an **Art**. Each Art lets its workers sense and shape one hidden layer of the world.

Generations ago the guilds created **the Binding**. Swear to one Art and it deepens. Every other Art fades from your senses. In return you get steady work, a guild hall and a pension. It was a sensible deal.

The cost showed up slowly. The old shared works of the realm need several Arts at once. Nobody alive can see enough layers to fix them. So they are failing.

You never took the oath. Being **Unbound** is ordinary and slightly embarrassing, like being a permanent student. No pension. Odd jobs. But you can learn any Art. You can also see where two Arts meet.

|     | **Your priority (from your doc)**          | **How the premise delivers it**                                     |
|-----|--------------------------------------------|---------------------------------------------------------------------|
| 🚫  | No chosen one and no amnesia               | Unbound is a common status. Tinkers and hedge healers share it.     |
| 🎓  | One character can learn every Art          | You never swore to just one.                                        |
| 👥  | NPCs are specialists with their own lives  | They chose security. Some can be helped to unbind and change jobs.  |
| 🔧  | Old services are failing (The Common Arts) | The shared works need several Arts at once.                         |
| ⚖️  | Conflicts between Arts can be solved       | Guild rivalries become quests that end in a technique joining both. |
| 🗝️  | Hidden professions stay discoverable       | Some Arts were never claimed by any guild. Those are the Lost Arts. |

The title now means three things: Arts practised outside the Binding, Arts no guild ever claimed and you.

## **2.2 Senses, verbs and tags: the heart of the design 💡**

Each Art gives you three things.

|     | **Piece** | **What it is**                                                                                        | **Example**                                             |
|-----|-----------|-------------------------------------------------------------------------------------------------------|---------------------------------------------------------|
| 👁️  | A Sense   | A hidden layer of the world you perceive for good once you learn the Art. No scanning mode to toggle. | After Tone, humming objects simply look and sound alive |
| ✋  | Verbs     | Real actions you can take on that layer                                                               | Tune, Mend, Graft, Soothe                               |
| 🏷️  | Tags      | Hidden labels on places, objects and creatures that say which verbs they answer to                    | The mill wheel is tagged broken, humming and marked     |

When you gain a new Sense, places you already know visibly change. Your tracker flags the ones worth a return trip, as your doc asks. No sweeping every room with a detector.

## **2.3 The twelve guild Arts**

Art names and first actions are ✅ from your doc. Senses and fight uses are 💡 proposed. These twelve stay a library, as your doc says. M1 uses three.

The table is tidy for reading. In the game the Arts will be lopsided. Each is judged by the activity it adds, not by filling every column.

|     | **Art**       | **Sense** | **First action**                 | **Hands on feel**                 | **In a fight**                     |
|-----|---------------|-----------|----------------------------------|-----------------------------------|------------------------------------|
| 🧪  | Apothecary    | Essence   | Prepare remedies                 | Crush, pour and heat at the bench | Thrown flasks and smoke            |
| 🌱  | Botany        | Growth    | Grow and graft plants            | Graft and tend out in the world   | Snare vines and living cover       |
| 🧵  | Enchanting    | Knots     | Bind a charm to a tool           | Trace a pattern on the object     | Charmed gear                       |
| ⚙️  | Artifice      | Workings  | Assemble components              | Snap parts into slots             | Gadgets and traps                  |
| 🔔  | Resonance     | Tone      | Tune an instrument to a material | Match pitch by ear and eye        | Stagger a foe by matching its tone |
| 🐾  | Creature care | Kinship   | Observe, treat and befriend      | Examine and treat in the field    | Calm, lure and call allies         |
| 🌙  | Dreamcraft    | Drift     | Enter a dream with permission    | Shape a dream scene               | Drowse and misdirect               |
| 🦋  | Metamorphosis | Shape     | Take a reversible form           | Rehearse a form                   | Switch forms mid fight             |
| 🚪  | Spatial arts  | Seams     | Use known magical routes         | Stitch two points together        | Blink and reposition               |
| 🕯️  | Memory arts   | Echoes    | Read a residual impression       | Piece an echo together            | Read a foe's tells early           |
| 🛡️  | Warding       | Strain    | Steady a curse                   | Draw a ward line on the ground    | Wards as walls and safe ground     |
| 🏛️  | Civic craft   | Custom    | Organize a local restoration     | Broker people and supplies        | Talk it down or call in favours    |

## **2.4 The Lost Arts 💡**

Six ideas for Arts no guild holds. They are the hidden clusters of the late game. None is confirmed.

|     | **Lost Art** | **The idea**                                                                    |
|-----|--------------|---------------------------------------------------------------------------------|
| 🗺️  | Waymaking    | Your map becomes a tool. Draw a route and a path appears.                       |
| ⛅  | Weathercraft | Bells and kites change local weather. Weather changes what a place offers.      |
| 🏠  | Hearthcraft  | Homes are half alive. Rooms wake up, warm up and help.                          |
| 📜  | Tallycraft   | The magic of bargains. Promises that hold. Paperwork with teeth.                |
| 🪦  | Restkeeping  | Tend graves and lay restless echoes to rest. Gentle, never horror.              |
| 🏮  | Lampwork     | Light as a material you can bend, store and weave. The lantern path leads here. |

## **2.5 Six more creative decisions 💡**

|     | **Topic**   | **My pick**                                                                                                                                                                      | **Why**                                                                                 |
|-----|-------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------|
| ⚔️  | Combat      | Fight with what you have learned. No combat class. Each Art adds a fight verb. Studying a creature unlocks real options such as a counter or a lure, never a plain damage bonus. | Combat becomes part of discovery. It stays real time and substantial, as your doc asks. |
| 🕰️  | Time        | Four phases of day. Time drifts gently as you play. Skip to any phase at a bed or hearth. Nothing ever expires.                                                                  | Night moths and market mornings become one more layer to explore. No clock to beat.     |
| 🏡  | Home        | The Waylodge: an abandoned hostel for travelling practitioners. Rooms wake as you learn Arts. Each region has a ruined one to restore for fast travel.                           | The workshop, fast travel and travelling door from your doc in one piece of fiction.    |
| 😏  | Tone        | Warm, earthy, dry and a little dark. Guild paperwork. Petty officials. A lantern with opinions.                                                                                  | Graveyard Keeper is one of your key references. Never horror.                           |
| 📖  | Main story  | The Common Arts stays optional. Three endings, each a set of real projects: rebuild the Common Halls, reform the guilds or found something new.                                  | The story moves through things you build, not cutscenes.                                |
| 🔦  | The lantern | Your first companion and the lesson of the whole game: tool, then lens, then living instrument, then doorway.                                                                    | Straight from your doc. It teaches that old things keep gaining new lives.              |

# **3. 🔁 The discovery engine**

This is how hundreds of discoveries keep arriving from the first hour to the last. Seven rules. Four rings. One budget. One simulator.

## **3.1 Seven rules, enforced by code 💡**

|     | **Rule**           | **What it means**                                                                                                                                                                               | **How I enforce it**                                                        |
|-----|--------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------|
| 🎯  | New activity first | Every major unlock adds something new to do, with its own actions and feel. New matches for old tags are a bonus, never the whole reward.                                                       | A major unlock with no new activity cannot ship.                            |
| ✖️  | Verbs times tags   | A new verb works on everything already tagged for it. A new object with three tags has three future uses.                                                                                       | Every pairing is explicit data with a test.                                 |
| 🔄  | Three lives        | Every key place and object gets at least three uses at different stages of the game.                                                                                                            | The validator counts them.                                                  |
| ❓  | Three answers      | Every unlock must say what you can do now, where it might work and what comes next.                                                                                                             | An unlock missing any answer cannot ship.                                   |
| 🚪  | Two ways in        | Important discoveries have more than one route: use, teacher, clue or research.                                                                                                                 | The validator flags key nodes with a single route.                          |
| 🔭  | One step teases    | You only see hints for things one step away. No distant teases.                                                                                                                                 | Hint text shows only when the needed skill is already visible in your tree. |
| 💌  | Leads, not timers  | After a quiet stretch the world offers one lead: a rumour, a visitor or a remark from the lantern. It points at something already in reach. It never hands out a free unlock. It never expires. | Leads are authored content, chosen by what you have used least.             |

## **3.2 Four rings: each adds new kinds of discovery 💡**

|     | **Ring**        | **Hours 📏**  | **New kinds of discovery that appear**                                                                                                         |
|-----|-----------------|---------------|------------------------------------------------------------------------------------------------------------------------------------------------|
| 🌱  | 1\. Foundations | 0 to 8        | Senses, first verbs, bench crafts, the lantern, hidden layers in known places, creature study facts                                            |
| 🔗  | 2\. Crossings   | 8 to 25       | Professions that join two Arts, regional styles of each Art, creature languages, companions, your first form, new regions                      |
| 🏗️  | 3\. Works       | 25 to 50      | Inventions with swappable parts, community services, creature and plant societies, repairing the old shared works, teaching NPCs, dream spaces |
| ✨  | 4\. Unbound     | 50 and beyond | Lost Arts, custom forms, the travelling door, masterworks, the Common Arts endings                                                             |

This is the guard against a game that piles everything up at the start. A late ring does not hold more of the same. It holds things the early game does not have at all.

## **3.3 Crossings: where two Arts meet 💡**

|     | **Arts joined**            | **Profession**      | **New activity**                                        |
|-----|----------------------------|---------------------|---------------------------------------------------------|
| 🩺  | Apothecary + Creature care | Menagerie physician | Treat magical illness in creatures and earn their trust |
| 🔔  | Resonance + Civic craft    | Bellwright          | Restore town bells that carry weather and warnings      |
| 🌙  | Botany + Dreamcraft        | Dream gardener      | Grow plants that only flower in dreams                  |
| 🕯️  | Memory arts + Warding      | Unpicker            | Trace a curse back to its cause and undo it kindly      |
| 🚪  | Spatial arts + Civic craft | Waykeeper           | Reopen the old routes between Waylodges                 |
| 🔧  | Enchanting + Artifice      | Instrument wright   | Build and awaken living instruments                     |

Twelve Arts make 66 possible pairs. About 25 become full professions. The rest get smaller joint techniques or nothing.

## **3.4 The content budget 📏**

|     | **Content**            | **Full game target**                                                  | **In the M1 slice**                           |
|-----|------------------------|-----------------------------------------------------------------------|-----------------------------------------------|
| 🎓  | Arts                   | 12 guild Arts and up to 6 Lost Arts                                   | 3 ✅                                          |
| 🌳  | Skill nodes            | About 420. At least one in three is a new action, not a number boost. | About 30                                      |
| ✋  | Verbs                  | About 90                                                              | 8 to 10                                       |
| 🏷️  | Tag families           | About 60                                                              | About 12                                      |
| 🔗  | Professions            | About 25                                                              | 1 teased                                      |
| 🐾  | Creatures              | About 60, each with 3 study facts                                     | 2 to 3 ✅                                     |
| 👥  | NPCs with stories      | About 80                                                              | 6 to 8 ✅                                     |
| 🗺️  | Places                 | 5 regions and about 60 locations, each with 4 layers                  | 1 village, a forest and 1 underground site ✅ |
| 📜  | Recipes and inventions | About 200                                                             | About 15                                      |
| 🏘️  | Community projects     | About 20                                                              | 1 ✅                                          |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p><strong>The cadence math.</strong> 420 nodes, 240 location layers, 180 creature facts, 200 recipes and 25 professions come to over 1,000 discoveries of all sizes.</p>
<p>About 250 of those are the noticeable kind. Across 60 to 80 hours that is one roughly every 15 to 20 minutes. About 30 are major. That is one every 2 to 3 hours. Both sit inside the targets in your doc. They stay estimates until real people play.</p></td>
</tr>
</tbody>
</table>

## **3.5 The pacing simulator 💡**

I cannot play the game. So I will build bot players that walk the discovery graph the way different people play.

|     | **Bot**           | **Plays like**                        |
|-----|-------------------|---------------------------------------|
| 🌿  | The Herbalist     | Sticks to one Art as long as possible |
| 🧭  | The Wanderer      | Explores first and crafts later       |
| ⚔️  | The Fighter       | Solves problems with combat           |
| 💬  | The Talker        | Solves problems through people        |
| 🏆  | The Completionist | Does everything in every place        |

Each bot reports dead ends, unreachable content, pileups of unlocks and long dry stretches. It runs on every change.

**Its limit:** it checks structure, not feeling. It only knows my time guesses. It cannot tell whether a discovery feels like one. Real play logs decide the pacing.

# **4. 🏗️ Technology and architecture**

## **4.1 The stack**

|     | **Layer**       | **Pick**                                               | **Why**                                                                                     |
|-----|-----------------|--------------------------------------------------------|---------------------------------------------------------------------------------------------|
| 💻  | Language        | TypeScript in strict mode                              | Catches mistakes before the game runs                                                       |
| 🎮  | Game framework  | Phaser 4.2.1 ✅                                        | Mature and code only. Reads Tiled maps. Handles keyboard, gamepad and touch.                |
| 🧰  | Build and tests | Vite, Vitest and Playwright with Chrome ✅             | All of them ran in my workspace today                                                       |
| 📐  | Content checks  | Zod schemas                                            | Bad content fails loudly before it reaches you                                              |
| 🗺️  | Maps            | Text blueprints I write, compiled into Tiled format    | I can read, compare and test maps as text. A human designer could open them in Tiled later. |
| 🪟  | Menus           | HTML and CSS drawn over the game                       | Faster to build and easier to read. Search and scrolling come free.                         |
| 💾  | Saves           | Browser storage plus save file export and import       | You never depend on the browser alone                                                       |
| 🚀  | Delivery        | Private Git repository, Netlify play links and itch.io | Netlify and itch.io are already part of your setup                                          |

## **4.2 Why not another engine**

|     | **Option**    | **Verdict**                                                                                           |
|-----|---------------|-------------------------------------------------------------------------------------------------------|
| 🤖  | Godot         | Excellent engine. Built around a visual editor I cannot operate. Its browser builds are much heavier. |
| 🧊  | Unity         | Same editor problem. Heavier still.                                                                   |
| 📦  | RPG Maker     | Fast for a standard RPG. It would fight every new mechanic you want.                                  |
| 🔨  | My own engine | Full control. Months spent rebuilding what Phaser gives for free.                                     |

## **4.3 Four layers**

|     | **Layer**    | **Holds**                                                                      | **Rule**                                                  |
|-----|--------------|--------------------------------------------------------------------------------|-----------------------------------------------------------|
| 📚  | Content      | Arts, nodes, verbs, tags, items, creatures, NPCs, places, quests and text      | Data only. Grouped into region packs.                     |
| 🧠  | Core         | Rules, discovery graph, interactions, inventory, quests, combat math and saves | No graphics code at all. Runs and tests without a screen. |
| 🖼️  | Presentation | Phaser scenes, animation, sound, input and menus                               | Shows what the core decides. Never decides rules.         |
| 🧰  | Tools        | Validator, pacing simulator, map compiler, art manifest and tuning panel       | Each one is built when content first needs it.            |

Because the core has no graphics code, changing engines later would mean rewriting one layer, not the game.

## **4.4 Twelve decisions that keep the future open**

|     | **Decision**                                                                                                                       | **What it prevents**                                                                         |
|-----|------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------|
| 🧠  | Rules live in a core with no graphics code                                                                                         | Engine lock in. It also lets bots play thousands of test runs.                               |
| 📦  | All content is data in region packs                                                                                                | Rewriting the engine to add an Art, a creature or a region                                   |
| 📝  | Conditions and effects are plain typed data checked by schemas. A small rules language comes only when repetition proves the need. | Special case scripts scattered everywhere, without building a programming language too early |
| 🆔  | Stable IDs for everything, including each placed object                                                                            | A map edit quietly breaking old saves                                                        |
| 💾  | Saves store facts only: what you learned, did and own. Everything else is worked out again on load.                                | Menus and saves disagreeing. Painful save upgrades.                                          |
| 🗃️  | Every released save version is kept as a permanent test                                                                            | An update that breaks a 40 hour save                                                         |
| 🎮  | Input is defined as actions, not keys                                                                                              | Craft scenes that only work with a mouse                                                     |
| 🧩  | The world is linked zones, not one giant map                                                                                       | Memory trouble on phones. It also lets regions ship as packs.                                |
| 🔤  | All text lives in string tables                                                                                                    | A costly rewrite to add French later                                                         |
| 🖼️  | Art is referenced by ID through a manifest                                                                                         | Being stuck with any asset. Better art or a human artist can replace one file.               |
| 🎲  | Fixed time step and seeded randomness                                                                                              | Bugs that cannot be repeated                                                                 |
| 🎚️  | Feel numbers live in data with a live tuning panel                                                                                 | Waiting on me to adjust a timing window you could tune yourself                              |

## **4.5 Screen and controls 💡**

These lock after the art test in Stage 0.

- **Screen:** 640 by 360 pixels inside, scaled up cleanly to fit any display.

- **Tiles:** 32 pixels. Characters about 48 pixels tall. Detailed but readable.

- **Controls:** the laptop leads, with keyboard, mouse or gamepad. The phone gets full exploring and crafting plus assisted combat.

- **Camera:** top down with one three quarter angle for every sprite, as your doc proposes.

# **5. 🎨 Art, sound and feel**

## **5.1 The art pipeline 💡**

|     | **Step**          | **What happens**                                                                                                                                                                     |
|-----|-------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 📕  | Style bible       | One page of rules: palette, outline, light direction, camera angle and sprite sizes. Earthy colours, moss greens, warm interiors and jewel toned magic. No pastel. No clutter.       |
| 🖼️  | Style anchor      | One approved image goes into every PixelLab generation that accepts one, so new art matches old art.                                                                                 |
| 🧪  | Hardest four test | One bench scene up close, one custom action animation, one odd creature and one dense village corner. If these pass, the rest will. You approve the look before any mass production. |
| 📒  | Art manifest      | Every asset is logged with its ID, prompt and settings. Any asset can be remade or replaced.                                                                                         |
| 👀  | Review            | I check every sprite sheet as an image. You approve anything that defines a look.                                                                                                    |

## **5.2 What PixelLab does well and where it strains ✅**

|     | **Area**            | **What I found today**                                                                                          |
|-----|---------------------|-----------------------------------------------------------------------------------------------------------------|
| 🧍  | People              | Eight directions. Ready made walk, idle, pick up and cast animations. Cheap.                                    |
| 🐕  | Four legged animals | Supported through templates                                                                                     |
| 🦋  | Odd creatures       | Moths, fungus folk and the like need a custom route. It costs more and needs testing.                           |
| 🟩  | Terrain             | Tile sets at 16, 24, 32 or 64 pixels that join cleanly. A premium mode accepts our palette or our style anchor. |
| 🔊  | Sound and music     | Locked on your tier. I will test ElevenLabs and Krea for sound in Stage 0.                                      |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p><strong>Art budget for M1 📏</strong> About 700 to 1,000 generations including retries. Your plan gives 2,000 a month. That allowance is shared with Lanternmere.</p>
<p><strong>If the art test falls short,</strong> three fallbacks in order: a simpler style PixelLab can hold, a pixel artist for hero pieces or plain shapes while the systems get built and the tools improve.</p></td>
</tr>
</tbody>
</table>

## **5.3 Feel: the part I hand to you**

- **Tuning panel:** sliders for timing windows, speeds and forgiveness. Change them while you play.

- **Play log:** an optional file that records unlock times, hints used and where you got stuck. Send it to me after a session.

- **Short feedback form:** five questions after each build.

- **A cap on your time:** each gate asks for about 20 minutes of play and those five questions. No more.

# **6. ✅ How I test before you see a build**

|     | **Level**             | **What it catches**                                                                                            | **Who and when**            |
|-----|-----------------------|----------------------------------------------------------------------------------------------------------------|-----------------------------|
| 🧪  | 1\. Rule tests        | A rule that gives the wrong result                                                                             | Me, on every change         |
| 📐  | 2\. Content validator | Broken links, unreachable nodes, items with no use, unlocks with no immediate action and tangled prerequisites | Me, on every change         |
| 🤖  | 3\. Bot playthroughs  | Dead ends, duplicate rewards and saves that do not reload exactly                                              | Me, on every change         |
| 📸  | 4\. Browser checks    | Scenes that fail to load or look wrong at laptop or phone size                                                 | Me, on every build          |
| ⏱️  | 5\. Pacing simulator  | Dead ends, pileups and dry stretches in the discovery graph. Structure only.                                   | Me, on every content change |
| 🎮  | 6\. Human playtest    | Anything that is not fun, not clear or not beautiful                                                           | You and your playtesters    |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p><strong>The gate:</strong> nothing new starts until levels 1 to 5 pass and you sign off on level 6.</p>
<p><strong>The feature ledger:</strong> for every feature I record what the player does, the reward, what gets saved and how it was tested. Your doc asks for exactly this.</p>
<p><strong>The voice check:</strong> you approve one sample scene per region. I hold every other line of writing to that voice.</p></td>
</tr>
</tbody>
</table>

# **7. 🗺️ Milestones**

M0 and M1 follow your doc. After that, every stage ends in a **finished chapter** you could release. Everything in M2 and M3 of your doc is still here, regrouped by chapter.

|     | **Stage**                                | **You get**                                                                                                                                                                     | **Gate to pass**                                                                             | **Size 📏**                    |
|-----|------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------|--------------------------------|
| 🧪  | Stage 0: Three proofs                    | A grey box toy of the mill with two Arts and three layers. The hardest four art test. Repository, play link and saving.                                                         | You want to run back to the mill. The art passes or we pick a fallback.                      | 4 to 6 sessions                |
| 🕹️  | M0: Interaction prototype                | One small village. Pick up, inspect and use. Inventory. Saving. One apothecary bench with timing forgiveness and input options built in.                                        | The bench feels good on keyboard, gamepad and touch                                          | 4 to 6 sessions                |
| 🎯  | M1: Vertical slice                       | Village, Waylodge, forest, one underground site, 6 to 8 NPCs, 2 to 3 creatures, three Arts, the lantern, one obstacle with two solutions, one fight and one restoration         | All 10 acceptance tests in your doc pass. 45 to 90 minutes of play.                          | 15 to 25 sessions              |
| 📕  | Chapter One: Alderreach                  | The first region as a finished game with an ending. Second background, companion behaviours, a hidden location, the Lead system, first profession, first form and a sound pass. | **First release.** You finish it and want more. Two outside playtesters finish without help. | Sized from the real cost of M1 |
| 🌍  | Chapter Two: Emberworks and Stillwater   | Two new regions, regional styles, about eight Arts, the spell workshop and relationship stories                                                                                 | Every new Art adds its own activity                                                          | Sized from Chapter One         |
| 🏗️  | Chapter Three: Underbough and High Weald | Inventions, services, societies, the old shared works, teaching and the last two regions                                                                                        | Bots and play logs show no dry stretches in the late game                                    | Sized from Chapter Two         |
| ✨  | Chapter Four: Unbound                    | Lost Arts, custom forms, the travelling door, masterworks and story endings                                                                                                     | The whole game is playable start to finish                                                   | Sized from Chapter Three       |
| 🚀  | Full launch                              | Store page, desktop and Android versions, more difficulty and accessibility options                                                                                             | Outside playtesters finish the full game without help                                        | Small                          |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p><strong>What a session means:</strong> one focused working chat with me. Early sizes are low confidence. After M1 I size each chapter from the measured cost of the one before, not from a guess.</p>
<p><strong>Honest size:</strong> the proofs and the slice are a matter of weeks. Chapter One is a real game with a real ending. The full game is a long haul. I will not promise a date for it.</p>
<p><strong>The stop rule:</strong> if the toy is not fun after two rounds of changes, we rethink Senses and tags before building anything more.</p></td>
</tr>
</tbody>
</table>

# **8. ⚠️ Risks and guardrails**

|     | **Risk**                          | **What could go wrong**                                             | **Guardrail**                                                                                                           |
|-----|-----------------------------------|---------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------|
| 🏁  | No finish line                    | A long build stalls before anything is complete                     | Chapters. Each one ends as a finished game. Chapter One is the first release.                                           |
| 🔁  | Discovery as chores               | New Arts feel like new keys for old locks                           | The fun toy in Stage 0. The new activity rule. Senses that are always on.                                               |
| ✍️  | Thin writing                      | Eighty NPCs of dialogue come out bland                              | A voice bible. You approve one sample scene per region. A humour pass on every script.                                  |
| ⏳  | Two games at once                 | This competes with Lanternmere for your time and your art credits   | My advice: a steady slow lane here until Lanternmere launches. The proofs and M0 need little art.                       |
| 🎮  | I cannot feel the game            | Timing or fun is off while every test passes                        | Your playtest gates every stage. Tuning panel. Play logs.                                                               |
| 🎨  | Art drift                         | Hundreds of generated assets stop matching                          | Style bible, locked palette, style anchor, manifest and your approval of the art test                                   |
| 🦋  | Odd creatures                     | PixelLab draws people and four legged animals best                  | The art test includes one. Keep silhouettes simple. Budget extra.                                                       |
| 🧮  | Art credits                       | 2,000 generations a month shared across two games                   | A budget per stage. Cheap modes for drafts. Top up only if needed.                                                      |
| 🔊  | Sound                             | No sound source is confirmed yet                                    | Test ElevenLabs and Krea in Stage 0. Decide before M1.                                                                  |
| 💾  | Browser saves                     | Browsers can clear stored data. Games embedded on itch.io add risk. | Save file export and import from day one. Ask the browser for lasting storage. Desktop version later.                   |
| 🕸️  | Prerequisite maze                 | The skill graph turns into admin instead of play                    | Validator limits: at most three prerequisites per node, two ways in on key nodes and depth caps                         |
| 💥  | Combination blowup                | Spell and invention combinations outgrow what can be tested         | An explicit matrix. Every pair has an authored result or a clear no response. Grow in tested modules.                   |
| 📚  | Content volume                    | Over 1,000 discoveries is a lot of writing and art                  | Region packs, standard content cards, the three lives rule and one ring at a time                                       |
| 🧠  | My memory between chats           | I start each chat fresh                                             | The repository is the source of truth. Plan, decision log and feature ledger live in this project. Tests act as memory. |
| 📱  | Phones and modest graphics chips  | Big scenes stutter                                                  | Linked zones, image sheets sized for phones, an effects budget and a test on your Pixel every stage                     |
| 🔒  | Choices that are costly to change | Camera angle, tile size and time model touch everything             | Lock them after the art test and M0. Cooperative play stays out of scope by design.                                     |

# **9. 🤔 What should I pick**

These are my picks. Change any of them.

|     | **Decision**     | **My pick**                           | **The other road**                                                       |
|-----|------------------|---------------------------------------|--------------------------------------------------------------------------|
| 🏁  | Finish line      | Chapters, starting with Alderreach    | One launch at the very end: nothing finished for a long time             |
| 🖥️  | Platform         | Browser first                         | Desktop only: more graphics headroom, but nothing on your phone          |
| 💻  | Lead device      | Laptop first, phone a strong second   | Phone first: bigger buttons and simpler combat everywhere                |
| ⚙️  | Engine           | Phaser 4 with TypeScript              | Godot: stronger for a human team with the editor open                    |
| 🎨  | Art source       | PixelLab with a style bible           | A pixel artist for hero pieces later. The manifest makes that swap easy. |
| 📏  | Tile size        | 32 pixels                             | 16 pixels: cheaper art, less detail than your references                 |
| 🌿  | Premise          | The Unbound and the Binding           | The lighter premise in your doc with no oath                             |
| 🕰️  | Time             | Four phases with no deadlines         | No day cycle at all: simpler, less life in the world                     |
| 🧑  | First background | Apprentice herbalist in Alderreach ✅ | Any of the other three in your doc                                       |

# **10. 📋 Next steps**

|     | **Who** | **Step**                                                                                               |
|-----|---------|--------------------------------------------------------------------------------------------------------|
| ☐   | You     | Say go or tell me which picks to change                                                                |
| ☐   | You     | Tell me where the code should live. A private GitHub repository is my pick. I can walk you through it. |
| ☐   | Me      | Save the approved plan and your design doc into this project so every chat here can see them           |
| ☐   | Me      | Proof 1: build the grey box toy and send you a play link                                               |
| ☐   | You     | Play the toy for 20 minutes. Tell me if you wanted to run back to the mill.                            |
| ☐   | Me      | Proof 2 and Proof 3: the hardest four art test and the full pipeline                                   |
| ☐   | Me      | Start M0 with the feature ledger from day one                                                          |

# **11. 🔍 Things to double check**

|     | **Item**                   | **Why**                                                                                                                                                    |
|-----|----------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| ⚖️  | PixelLab terms for selling | Their help says generated art may be used commercially on your tier. Read the terms yourself before you sell. I am not a lawyer.                           |
| 🔊  | Sound source               | ElevenLabs and Krea are connected but untested for game sound.                                                                                             |
| 🔗  | Code home                  | I have not yet confirmed that I can connect to a Git repository of yours.                                                                                  |
| 🏷️  | Names                      | Veyr, Waylodge, the Binding and the Lost Art names are working names. I have not checked them against existing games or trademarks.                        |
| 🆕  | Phaser 4                   | It became stable in April 2026, so it is young. I know Phaser 3 more deeply. I will lock the exact version and work from the type files that ship with it. |
| 📏  | My numbers                 | Hours, counts, sessions and art budgets are estimates until tested.                                                                                        |

## **What I assumed**

- This game ships under Oakroot Studio.

- Your laptop with Iris Xe graphics leads. Your Pixel phone is a strong second.

- Single player. English first.

- We start from scratch with no existing code.

# **12. 🔪 What changed in version 1.1**

Two prompts from your directory tested version 1.0: \#2 Ruthless Critic and \#3 Reverse Engineer. The full results are in the stress test doc. These are the changes they forced.

|     | **Change**                                                                | **Why**                                                           |
|-----|---------------------------------------------------------------------------|-------------------------------------------------------------------|
| 🏁  | The game ships in chapters. Chapter One: Alderreach is the first release. | Critic: nothing was finished until the very end                   |
| 🧪  | Stage 0 becomes three proofs: fun, art and pipeline                       | Reverse Engineer: test the biggest unknowns in the cheapest order |
| 👁️  | Senses are always on. No scanning mode.                                   | Critic: twelve detector views turn discovery into chores          |
| 🎯  | New rule: every major unlock adds a new activity                          | Critic: verbs and tags alone are lock and key                     |
| 🎨  | The art test covers the hardest four, with fallbacks                      | Critic: the style room tested the easy parts                      |
| 📝  | The rules language waits until repetition proves the need                 | Critic: factory before product                                    |
| ♿  | Timing forgiveness and input options move from the end to M0              | Critic: your doc asks for them in the bench scenes                |
| 💻  | The laptop leads. The phone is a strong second.                           | Critic: three first class control schemes triple the work         |
| 📏  | Later stages are sized from measured cost                                 | Critic: my numbers had no evidence                                |
| ✍️  | A voice bible and one approved sample scene per region                    | Critic: eighty NPCs with no quality bar                           |
| ⏱️  | The simulator is a structure check, not proof of pacing                   | Critic: it tested my guesses against my guesses                   |
| 🛑  | A stop rule if the toy is not fun                                         | Reverse Engineer: decide early, while change is cheap             |
