// The session ties the rules to the screen. It owns the game state, runs every interaction from start to finish,
// decides what the player is shown and keeps the save up to date.
import { gainXp } from "../core/skills";
import { levelProgress, skillLevel } from "../core/skills";
import { BUILD } from "../content";
import { loadPack, nameVars, t as tr, type Pack } from "../core/content";
import { currentLead, hintFor } from "../core/leads";
import { playLogText, summarize } from "../core/playlog";
import {
  beginAction, companionOf, finishAction, finishDialogueChoice, finishDialogueNode, finishItemUse, itemUses, opportunities, pickDialogueNode, type Action, type ItemUse,
} from "../core/resolver";
import { deserialize, SaveError, serialize } from "../core/save";
import type { Effect } from "../core/schema";
import { allHold, applyEffects, arrive, dueRemark, hasPerk, logEvent, newGame, type GameEvent, type GameState } from "../core/state";
import type { ArtEntry, BagEntry, TrackerData, UI, UiModel } from "../ui/ui";
import type { Sound } from "./audio";
import type { Input } from "./input";
import type { SenseColour } from "./palette";
import { PORTRAIT_URL, SHEET_URL, SHEETS } from "./sprites";

// A new key for the second attempt. A finished save from the first toy must not open in this one.
const SAVE_KEY = "unboundarts.toy1b.save";
const SETTINGS_KEY = "unboundarts.toy.settings";

/** How a finger walks on a touch screen (D70): tap where to go, a thumb stick that appears under the thumb, or both. */
export type WalkMode = "both" | "tap" | "stick" | "pad";
export interface Settings {
  volume: number;
  assist: boolean;
  walk: WalkMode;
}

/** What the session needs from the world on screen. */
export interface WorldView {
  changeZone(zone: string, spawn: string, face?: number): Promise<void>;
  rebuild(): void;
  flagSet(id: string): void;
  sensePulse(colour: SenseColour): void;
  companionVisit(objId: string): Promise<void>;
}

/** A living thing being called out of hiding. The hands on screen writes this, the world draws it. */
export interface CallStage {
  sprite: string;
  from: [number, number]; // tile coordinates
  to: [number, number];
  progress: number; // 0 at its hole, 1 at the offering
  close: boolean; // is the hum close to its note right now
  sinceFlinch: number; // milliseconds since it last flinched, or forever
  done: boolean;
}

/** What the session needs from the hands on interactions. */
export interface PuzzleRunner {
  run(puzzleId: string): Promise<boolean>;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private windows can refuse storage. The game still runs, it just cannot remember. */
  }
}

export class Session implements UiModel {
  pack: Pack;
  state: GameState;
  prefs: Settings = { volume: 0.6, assist: false, walk: "both" };
  ui!: UI;
  world!: WorldView;
  puzzles!: PuzzleRunner;
  stage: { call: CallStage | null } = { call: null };
  started = false; // false while the title screen is up
  build = BUILD;
  private running = 0;
  private saveTimer: number | null = null;

  constructor(rawPack: unknown, public sound: Sound, public input: Input) {
    this.pack = loadPack(rawPack);
    this.state = newGame(this.pack);
    const s = read(SETTINGS_KEY);
    if (s) {
      try {
        const parsed = JSON.parse(s);
        if (typeof parsed.volume === "number") this.prefs.volume = Math.min(1, Math.max(0, parsed.volume));
        if (typeof parsed.assist === "boolean") this.prefs.assist = parsed.assist;
        if (["both", "tap", "stick", "pad"].includes(parsed.walk)) this.prefs.walk = parsed.walk;
      } catch {
        /* keep the defaults */
      }
    }
    this.sound.setVolume(this.prefs.volume);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.saveNow();
    });
    window.addEventListener("pagehide", () => this.saveNow());
  }

  /** Words by key. Names the player has chosen, like the thrum's, are filled in everywhere without being asked for. */
  t = (key: string, vars?: Record<string, string | number>): string => tr(this.pack, key, { ...nameVars(this.pack, this.state.flags), ...vars });

  /** True while an interaction is playing out. The player cannot walk off in the middle of one. */
  get busy(): boolean {
    return this.running > 0 || !this.started || this.ui.modal;
  }

  // ------------------------------------------------------------------ saving
  hasSave(): boolean {
    return read(SAVE_KEY) !== null;
  }

  loadSave(): boolean {
    const text = read(SAVE_KEY);
    if (!text) return false;
    try {
      this.state = deserialize(text, this.pack);
      return true;
    } catch {
      return false;
    }
  }

  /** A practice run (the "try" link) never touches the real save on the device. */
  practice = false;

  saveNow(): void {
    if (!this.started || this.practice) return;
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    write(SAVE_KEY, serialize(this.state, BUILD));
  }

  scheduleSave(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 500);
  }

  startNew(): void {
    this.state = newGame(this.pack);
    logEvent(this.state, "new_game", BUILD);
  }

  // ------------------------------------------------------------------ what the player sees around the edges
  refreshHud(): void {
    const lead = currentLead(this.state, this.pack);
    this.ui.setLead(this.t(lead ? lead.leadKey : "lead.done"));
    this.ui.showTabs({ bag: this.state.items.size > 0, arts: this.state.arts.size > 0, tracker: this.state.discovered.length > 0 });
  }

  /** Hold the game still while something outside it happens: the playtest questions (D75). */
  pauseFor(run: () => Promise<void>): Promise<void> {
    return this.guard(run);
  }

  private async guard(run: () => Promise<void>): Promise<void> {
    if (this.running > 0) return;
    this.running += 1;
    try {
      await run();
    } finally {
      this.running -= 1;
      this.refreshHud();
      this.scheduleSave();
    }
  }

  // ------------------------------------------------------------------ doing things
  act(action: Action): Promise<void> {
    return this.guard(async () => {
      // A friend who can get into this kind of thing goes in first. The words wait until it is back out.
      const friend = companionOf(this.state, this.pack);
      if (friend && action.rule.verb && friend.perksAt.includes(action.afford.tag)) await this.world.companionVisit(action.objId);
      const out = beginAction(this.state, this.pack, action);
      if (out.kind === "blocked") {
        this.sound.play("wrong");
        await this.ui.say(this.t(out.key));
      } else if (out.kind === "text") {
        if (action.rule.kind === "take") this.sound.play("take");
        await this.present(out.events, () => this.ui.say(this.t(out.key)));
      } else if (out.kind === "none") {
        await this.present(out.events);
      } else if (out.kind === "puzzle") {
        if (!(await this.puzzles.run(out.puzzleId))) return;
        const done = finishAction(this.state, this.pack, action);
        await this.present(done.events, done.key ? () => this.ui.say(this.t(done.key!)) : undefined);
      } else if (out.kind === "dialogue") {
        await this.talkTo(out.dialogueId);
      }
    });
  }

  /** Run one turn of a conversation: the first node whose moment has come, with its answers and any hands on work. */
  private async talkTo(dialogueId: string): Promise<void> {
    const { dialogue, node } = pickDialogueNode(this.state, this.pack, dialogueId);
    const speaker = this.t(dialogue.speakerKey);
    const face = dialogue.portrait ? PORTRAIT_URL[dialogue.portrait] : undefined;
    const talk = (keys: string[]) => this.ui.sayAll(keys.map((k) => this.t(k)), speaker, face);
    const events: GameEvent[] = [];
    if (node.choice) {
      // The last line is the question. It stays on screen with the answers under it.
      await talk(node.lines.slice(0, -1));
      const ask: Parameters<UI["ask"]>[0] = { speaker, text: this.t(node.lines[node.lines.length - 1]!), options: node.choice.options.map((o) => this.t(o.labelKey)) };
      if (face) ask.portrait = face;
      const pick = await this.ui.ask(ask);
      const settle = () => {
        const picked = finishDialogueChoice(this.state, this.pack, dialogue.id, node.id, pick);
        for (const e of picked.events) if (e.type === "flag") this.world.flagSet(e.id);
        events.push(...picked.events);
      };
      // An answer counts at once, so the reply can use a name just chosen. If hands on work follows, it only
      // counts once that work is done: stepping away must leave the question open, not half answered.
      if (!node.puzzle) settle();
      await talk(node.choice.options[pick]!.lines ?? []);
      if (node.puzzle) {
        if (!(await this.puzzles.run(node.puzzle))) return;
        settle();
      }
    } else {
      await talk(node.lines);
      if (node.puzzle && !(await this.puzzles.run(node.puzzle))) return;
    }
    events.push(...finishDialogueNode(this.state, this.pack, dialogue.id, node.id));
    await this.present(events, node.afterLines ? () => talk(node.afterLines!) : undefined);
  }

  useItem(use: ItemUse): Promise<void> {
    return this.guard(async () => {
      if (use.dialogue) {
        await this.talkTo(use.dialogue);
        return;
      }
      if (use.puzzle && !(await this.puzzles.run(use.puzzle))) return;
      const events = finishItemUse(this.state, this.pack, use);
      await this.present(events, use.doneKey ? () => this.ui.say(this.t(use.doneKey!)) : undefined);
    });
  }

  /** The player walked into a named area. */
  enterArea(areaId: string, effects: Effect[] | undefined): void {
    logEvent(this.state, "enter", areaId);
    const events = applyEffects(this.state, this.pack, effects);
    if (events.length) void this.guard(() => this.present(events));
  }

  /**
   * Show the player what just happened, in a steady order: the world reacts, small notices appear,
   * any words are spoken, then at most one card at a time. Nothing piles up.
   */
  private async present(events: GameEvent[], words?: () => Promise<void>): Promise<void> {
    for (const e of events) if (e.type === "flag") this.world.flagSet(e.id);
    for (const e of events) {
      if (e.type === "item" && e.delta > 0) this.ui.toast(this.t("ui.toast.got", { name: this.t(this.pack.items.get(e.id)!.nameKey) }));
      if (e.type === "discovery") {
        const d = this.pack.discoveries.find((x) => x.id === e.id)!;
        if (d.size !== "major") {
          this.ui.toast(this.t("ui.toast.discovery", { name: this.t(d.nameKey) }), "discovery");
          this.sound.play("discovery");
        }
      }
      // a node that came with its Art needs no notice of its own: the Art's card says it all
      if (e.type === "level") {
        this.ui.toast(this.t("ui.level.up", { art: this.t(this.pack.arts.get(e.art)!.nameKey), level: String(e.level) }), "discovery");
        this.sound.play("unlock");
      }
      if (e.type === "node" && !events.some((x) => x.type === "art")) {
        const n = [...this.pack.arts.values()].flatMap((a) => a.nodes).find((x) => x.id === e.id)!;
        this.ui.toast(this.t("ui.node.learned", { name: this.t(n.nameKey) }), "discovery");
        this.sound.play("unlock");
      }
    }
    this.refreshHud();
    if (words) await words();
    for (const e of events) if (e.type === "say") await this.ui.say(this.t(e.key));
    for (const e of events) {
      if (e.type !== "art" && e.type !== "cap") continue;
      const unlock = this.pack.unlocks.get(e.id);
      if (!unlock) continue;
      const caps = e.type === "art" ? this.pack.arts.get(e.id)!.caps : [e.id];
      const sense = this.pack.senses.find((s) => caps.includes(s.grantedBy));
      const colour = sense?.colour ?? "amber";
      const places = opportunities(this.state, this.pack)
        .map((o) => `${this.t(this.pack.locations.get(o.locId)!.nameKey)} (${o.objIds.length})`)
        .join(", ");
      const card = { title: this.t(unlock.titleKey), colour, now: this.t(unlock.nowKey), where: this.t(unlock.whereKey), next: this.t(unlock.nextKey) } as Parameters<UI["unlockCard"]>[0];
      if (unlock.senseKey) card.sense = this.t(unlock.senseKey);
      const friend = unlock.kind === "friend" ? companionOf(this.state, this.pack)?.sprite : undefined;
      if (friend && SHEETS[friend] && SHEET_URL[friend]) card.picture = { url: SHEET_URL[friend]!, w: SHEETS[friend]!.w, h: SHEETS[friend]!.h };
      if (places) card.places = this.t("ui.unlock.return", { places });
      await this.ui.unlockCard(card);
      this.world.sensePulse(colour);
      this.refreshHud();
    }
    for (const e of events) if (e.type === "goto") {
      await this.world.changeZone(e.zone, e.spawn);
      await this.arrived();
    }
    for (const e of events) {
      if (e.type !== "end") continue;
      this.saveNow();
      const sum = summarize(this.state, this.pack);
      await this.ui.end({
        minutes: sum.minutes,
        found: this.state.discovered.length,
        total: this.pack.discoveries.length,
        copy: (answers) => {
          logEvent(this.state, "feedback", JSON.stringify(answers));
          this.scheduleSave();
          return playLogText(this.state, BUILD, answers, this.pack);
        },
      });
    }
    await this.speakUp();
  }

  /** A companion says something by itself when its moment comes: once, and never more than one thing at a time. */
  private async speakUp(): Promise<void> {
    const r = dueRemark(this.state, this.pack);
    if (!r) return;
    this.state.flags.add(`said.${r.id}`);
    logEvent(this.state, "remark", r.id);
    await this.ui.say(this.t(r.key), this.t(r.speakerKey));
  }

  // ------------------------------------------------------------------ a creature that can fight
  private creature() {
    return this.pack.zones.get(this.state.zone)?.creature;
  }

  /** Look at the creature. What you see depends on what it is doing and what you know: this is how you study it. */
  studyBeast(phase: "open" | "roam"): Promise<void> {
    return this.guard(async () => {
      const cr = this.creature();
      if (!cr) return;
      let key = "beast.look.roam";
      const fx: Effect[] = [];
      if (phase === "open" && !this.state.flags.has(cr.thornFlag)) {
        key = "beast.look.thorn";
        fx.push({ setFlag: cr.thornFlag });
      } else if (this.state.caps.has("cap.tune") && !this.state.flags.has(cr.noteFlag)) {
        key = "beast.look.note";
        fx.push({ setFlag: cr.noteFlag });
      } else if (phase === "open") key = "beast.look.open";
      else if (this.state.flags.has(cr.noteFlag)) key = "beast.look.known";
      logEvent(this.state, "study", key);
      const events = applyEffects(this.state, this.pack, fx);
      await this.present(events, () => this.ui.say(this.t(key)));
    });
  }

  /** The fight is over: driven off with flares, or calmed by treating what was wrong with it. */
  beastDone(how: "fled" | "calm"): Promise<void> {
    return this.guard(async () => {
      const cr = this.creature();
      if (!cr) return;
      logEvent(this.state, "fight", how);
      const fx = how === "fled" ? cr.fledEffects : [{ take: cr.treatItem }, ...cr.calmEffects];
      const events = applyEffects(this.state, this.pack, fx);
      await this.present(events, () => this.ui.say(this.t(how === "fled" ? "beast.done.fled" : "beast.done.calm")));
    });
  }

  // ------------------------------------------------------------------ a swarm that fights for the light (D74)
  private swarmDef() {
    return this.pack.zones.get(this.state.zone)?.swarm;
  }

  /** Look at the swarm: what they are and, when some are reeling, what to do now. */
  studySwarm(dizzy: boolean): Promise<void> {
    return this.guard(async () => {
      logEvent(this.state, "study", "swarm");
      await this.ui.say(this.t(dizzy ? "swarm.look.dizzy" : "swarm.look"));
    });
  }

  /** Every moth sent off. */
  swarmDone(): Promise<void> {
    return this.guard(async () => {
      const sw = this.swarmDef();
      if (!sw) return;
      logEvent(this.state, "fight", "swarm");
      const events = applyEffects(this.state, this.pack, sw.doneEffects);
      await this.present(events, () => this.ui.say(this.t("swarm.done")));
    });
  }

  /** A short line on screen saying what a fight move just did (D76). Throttled so a busy moment does not pile up words. */
  private lastNote = { key: "", at: 0 };
  fightNote(key: string, vars: Record<string, string> = {}): void {
    const now = performance.now();
    if (key === this.lastNote.key && now - this.lastNote.at < 1500) return;
    this.lastNote = { key, at: now };
    this.ui.fightLine(this.t(key, vars));
  }

  /** The first time the moths are met, a few plain lines on how this fight works (D76). */
  swarmIntro(): Promise<void> {
    return this.guard(async () => {
      applyEffects(this.state, this.pack, [{ setFlag: "moths.intro" }]);
      await this.ui.say(this.t("moths.intro.1"));
      await this.ui.say(this.t("moths.intro.2"));
    });
  }

  /** A fight move that is an Art practised: a hum is Resonance, smoke is Apothecary. Earns experience without stopping the fight for words. */
  /** Something picked up off the floor in a fight (D80): into the Bag, with a word on the fight line unless quiet. */
  fightPickup(item: string, quiet = false): void {
    applyEffects(this.state, this.pack, [{ give: item }]);
    logEvent(this.state, "pickup", item);
    this.refreshHud();
    if (!quiet) {
      this.sound.play("tick");
      this.fightNote("moths.note.pickup", { item: this.t(this.pack.items.get(item)!.nameKey) });
    }
  }

  fightPractice(verb: string, item?: string): void {
    if (item) applyEffects(this.state, this.pack, [{ take: item }]);
    const events = [...gainXp(this.state, this.pack, verb, "act", false), ...applyEffects(this.state, this.pack, [])];
    logEvent(this.state, "fightmove", verb);
    this.refreshHud();
    if (events.length) void this.present(events);
  }

  /** Out of hearts. Nothing is lost: you come to at the Waylodge with everything you had. */
  knockedOut(): Promise<void> {
    return this.guard(async () => {
      logEvent(this.state, "fight", "down");
      await this.world.changeZone("alderreach.waylodge", "door", 2);
      await this.ui.say(this.t("beast.down"));
      await this.arrived();
      this.refreshHud();
    });
  }

  /** Whatever grew here while the player was away shows now. */
  private async arrived(): Promise<void> {
    const events = arrive(this.state, this.pack);
    if (events.length) await this.present(events);
  }

  /** The player walked into a way out. The world fades, the place changes and the save is brought up to date. */
  async leaveBy(zone: string, spawn: string, face?: number): Promise<void> {
    this.running += 1;
    try {
      this.sound.play("door");
      await this.world.changeZone(zone, spawn, face);
      await this.arrived();
      this.refreshHud();
      this.scheduleSave();
      await this.speakUp();
    } finally {
      this.running -= 1;
    }
  }

  // ------------------------------------------------------------------ what the menus show
  bag(): BagEntry[] {
    return [...this.state.items.keys()].map((id) => {
      const item = this.pack.items.get(id)!;
      return {
        id,
        name: this.t(item.nameKey),
        desc: this.t(item.descKey),
        uses: itemUses(this.state, this.pack, id).map((u) => ({ label: this.t(u.labelKey), run: () => void this.useItem(u) })),
      };
    });
  }

  /** A perk from a learned node of an Art's tree. */
  perk(name: string): boolean {
    return hasPerk(this.state, this.pack, name);
  }

  arts(): ArtEntry[] {
    return [...this.state.arts].map((id) => {
      const art = this.pack.arts.get(id)!;
      const sense = this.pack.senses.find((s) => art.caps.includes(s.grantedBy));
      const entry: ArtEntry = {
        name: this.t(art.nameKey),
        blurb: this.t(art.blurbKey),
        level: skillLevel(this.state, id),
        progress: levelProgress(this.state, id),
        nodes: art.nodes.flatMap((n): ArtEntry["nodes"] => {
          const st = this.state;
          const after = n.after ?? [];
          if (st.nodes.has(n.id)) return [{ name: this.t(n.nameKey), desc: this.t(n.descKey), kind: n.kind, status: "learned" as const, ways: [] }];
          if (after.every((a) => st.nodes.has(a))) {
            const ways = (n.ways ?? []).map((w) => ({ text: this.t(w.howKey), done: allHold(st, w.when) }));
            return [{ name: this.t(n.nameKey), desc: this.t(n.descKey), kind: n.kind, status: "open" as const, ways }];
          }
          // one step teases: a shape only when something it comes after is already learned
          const near = after.find((a) => st.nodes.has(a));
          if (n.silhouette && near) {
            const prev = art.nodes.find((x) => x.id === near)!;
            return [{ name: "? ? ?", desc: this.t("ui.arts.shape", { node: this.t(prev.nameKey) }), kind: n.kind, status: "shape" as const, ways: [] }];
          }
          return [];
        }),
      };
      if (sense) entry.sense = { name: this.t(sense.nameKey), desc: this.t(sense.descKey), colour: sense.colour };
      return entry;
    });
  }

  tracker(): TrackerData {
    return {
      places: opportunities(this.state, this.pack).map((o) => ({ name: this.t(this.pack.locations.get(o.locId)!.nameKey), count: o.objIds.length })),
      found: this.state.discovered.map((id) => {
        const d = this.pack.discoveries.find((x) => x.id === id)!;
        return { name: this.t(d.nameKey), size: d.size };
      }),
      total: this.pack.discoveries.length,
    };
  }

  hint(level: 0 | 1 | 2): string | undefined {
    const key = hintFor(this.state, this.pack, level);
    this.scheduleSave();
    return key ? this.t(key) : undefined;
  }

  settings(): Settings {
    return this.prefs;
  }

  setVolume(v: number): void {
    this.prefs.volume = v;
    this.sound.setVolume(v);
    this.sound.play("tick");
    write(SETTINGS_KEY, JSON.stringify(this.prefs));
  }

  setWalk(w: WalkMode): void {
    this.prefs.walk = w;
    logEvent(this.state, "walk", w);
    write(SETTINGS_KEY, JSON.stringify(this.prefs));
  }

  setAssist(on: boolean): void {
    this.prefs.assist = on;
    logEvent(this.state, "assist", on ? "on" : "off");
    write(SETTINGS_KEY, JSON.stringify(this.prefs));
  }

  exportSave(): string {
    return serialize(this.state, BUILD);
  }

  importSave(text: string): string | null {
    try {
      this.state = deserialize(text.trim(), this.pack);
    } catch (e) {
      return e instanceof SaveError ? e.message : "Unknown problem.";
    }
    this.saveNow();
    this.world.rebuild();
    this.refreshHud();
    return null;
  }

  reset(): void {
    this.startNew();
    this.saveNow();
    this.world.rebuild();
    this.refreshHud();
  }

  playLog(): string {
    return playLogText(this.state, BUILD, undefined, this.pack);
  }
}
