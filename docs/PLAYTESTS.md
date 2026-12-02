# Playtests

**The rule:** every time Leanne is asked to play, the request comes with the exact questions she needs to answer. No open "tell me what you think". Each question has answer choices she can click or copy. Each answer leads to a named next step.

Every playtest request must state five things:

1. **The link** and which device to use.
2. **How long** it should take.
3. **Where to stop.**
4. **The exact questions**, with answer choices.
5. **What each answer decides.**

The same questions are built into the end card of the build, so the answers can be clicked in the game and copied with one button. The play log that copies with them already records minutes played, hints used, how fast she went back to the mill after each Art and any hands on screen she stepped away from. She never has to remember those.

---

## Playtest 1: the mill toy (Proof 1)

| | |
|---|---|
| 🔗 **Link** | https://unbound-arts-play.netlify.app on the laptop, in Chrome, sound on |
| ⏱️ **How long** | About 20 minutes |
| 🛑 **Where to stop** | The end card, after the lantern reads the scratches by the mill door |
| 📅 **Asked** | 2026-12-02 |
| 📥 **Answers** | Received 2026-12-02. Full log in `docs/playtest_logs/2026_12_02_playtest_1_leanne.txt` |
| 🚦 **Verdict** | **Did not pass.** The mill did not pull her back. |

### The exact questions

| # | Question | Answer choices |
|---|---|---|
| 1 | After you learned Mend, did you want to go back to the mill? | Yes · A bit · No |
| 2 | After you learned Tune, did you want to go back again? | Yes, even more · About the same · Less · No |
| 3 | Which felt better in your hands? | Mend · Tune · Both · Neither |
| 4 | Did the mill feel like a different place each visit? | Yes · Somewhat · No |
| 5 | Anything confusing, annoying or great? | Optional. A few words. |

### What each answer decides

| # | If the answer is | Then |
|---|---|---|
| 1 and 2 | Yes both times | The core loop passes. Move on to Proof 2, the art test. |
| 1 and 2 | A bit, About the same or Less | The loop is too weak. Each return visit gets a bigger payoff before any art is made. |
| 1 and 2 | No | Stop and rethink the core loop with Leanne before building more. |
| 3 | Mend or Tune | The other one gets reworked first. |
| 3 | Neither | Both hands on screens get redesigned before any new ones are built. |
| 4 | Somewhat or No | Each layer must change how the place looks and sounds, not only what can be done there. |
| 5 | Anything | It goes on the fix list and gets fixed before the next stage. |

### The answers

| # | Question | Leanne's answer |
|---|---|---|
| 1 | After you learned Mend, did you want to go back to the mill? | **No** |
| 2 | After you learned Tune, did you want to go back again? | **No** |
| 3 | Which felt better in your hands? | **Both** |
| 4 | Did the mill feel like a different place each visit? | **No** |
| 5 | Anything confusing, annoying or great? | "I liked it, but it didn't really pull me back to fix the mill. The text was also at the bottom of the window and too small. It was interesting, but lacked...character." |

**From the play log:** 9 minutes, all 16 discoveries, no hints. She went back to the mill 104 seconds after learning Mend and 40 seconds after learning Tune. Between learning Mend and going back she talked to Hesper three times in a row and got the same two lines each time. No hands on screen took longer than 35 seconds.

### One follow up question

Asked the same day, as a click to answer: "The mill toy did not pull you back. Which of these was missing for you? Pick every one that fits."

| Choice | Picked |
|---|---|
| A reason to care: no person, creature or mystery I wanted to help or figure out | ✅ Yes |
| Something new to do: going back was the same two screens again, not a new activity | ✅ Yes |
| A payoff I could feel: fixing it should have changed the place or given me something to use | ✅ Yes |
| It told me where to go: I was following the lead line, not my own curiosity | No |

### What this decided

1. **The art test is on hold.** Nothing new is built on top of a loop that does not pull.
2. **The hands on screens stay.** Both felt good.
3. **The lead line stays.** Being pointed at the mill was not the problem.
4. **The toy gets rebuilt as Proof 1B** around the three things that were missing: a reason to care, a new thing to do on each return and a payoff she can feel.
5. Dialogue text is bigger and sits higher on the screen (build 0.1.2).

### Reported during play

| Date | What Leanne said | What was found | What changed |
|---|---|---|---|
| 2026-12-02 | "You should be able to go to the next by pressing space." | Space was wired to move dialogue on, but each line typed out letter by letter and a press during typing only finished the line. That looked exactly like the key doing nothing. The box also never said which key to press. | Lines now show whole at once. One press of Space, Enter, E or a click moves on, every time. The box and the prompt show the Space key. Keys are also read by character when a keyboard does not report positions. |
| 2026-12-02 | "You should also be able to exit the dialogue by clicking anywhere." | Only a click on the dialogue box itself moved it on. | A click or a tap anywhere on the screen now moves dialogue on, one line per click. A click outside a menu closes the menu. The card for a new Art still needs its own button, so a stray click cannot hide it unread. |
| 2026-12-02 | "The text was also at the bottom of the window and too small." | Dialogue sat on the bottom edge at a fixed small size. It shrank further in a short window. | Dialogue text is about a quarter bigger, the speaker's name is bigger and the box sits higher. Words beside the speaker's head are planned for Proof 1B. |
| 2026-12-02 | "For each time you want me to playtest, I need exact questions to answer." | The questions only existed inside the end card. | This file and the rule at the top of it. |
