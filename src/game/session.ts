// The session ties the rules to the screen. It owns the game state, runs every interaction from start to finish,
// decides what the player is shown and keeps the save up to date.
import { BUILD } from "../content";
import { loadPack, t as tr, type Pack } from "../core/content";
import { currentLead, hintFor } from "../core/leads";
import { playLogText, summarize } from "../core/playlog";
import {
  beginAction, finishAction, finishDialogueNode, finishItemUse, itemUses, opportunities, pickDialogueNode, type Action, type ItemUse,
} from "../core/resolver";
import { deserialize, SaveError, serialize } from "../core/save";
import type { Effect } from "../core/schema";
import { applyEffects, logEvent, newGame, type GameEvent, type GameState } from "../core/state";
import type { ArtEntry, BagEntry, TrackerData, UI, UiModel } from "../ui/ui";
import type { Sound } from "./audio";
import type { Input } from "./input";

const SAVE_KEY = "unboundarts.toy.save";
const SETTINGS_KEY = "unboundarts.toy.settings";

export interface Settings {
  volume: number;
  assist: boolean;
}

/** What the session needs from the world on screen. */
export interface WorldView {
  changeZone(zone: string, spawn: string): Promise<void>;
  rebuild(): void;
  flagSet(id: string): void;
  sensePulse(colour: "amber" | "teal" | "violet"): void;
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
  prefs: Settings = { volume: 0.6, assist: false };
  ui!: UI;
  world!: WorldView;
  puzzles!: PuzzleRunner;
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

  t = (key: string, vars?: Record<string, string | number>): string => tr(this.pack, key, vars);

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

  saveNow(): void {
    if (!this.started) return;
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
        const { dialogue, node } = pickDialogueNode(this.state, this.pack, out.dialogueId);
        const speaker = this.t(dialogue.speakerKey);
        await this.ui.sayAll(node.lines.map((k) => this.t(k)), speaker);
        if (node.puzzle && !(await this.puzzles.run(node.puzzle))) return;
        const events = finishDialogueNode(this.state, this.pack, dialogue.id, node.id);
        await this.present(events, node.afterLines ? () => this.ui.sayAll(node.afterLines!.map((k) => this.t(k)), speaker) : undefined);
      }
    });
  }

  useItem(use: ItemUse): Promise<void> {
    return this.guard(async () => {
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
      if (places) card.places = this.t("ui.unlock.return", { places });
      await this.ui.unlockCard(card);
      this.world.sensePulse(colour);
      this.refreshHud();
    }
    for (const e of events) if (e.type === "goto") await this.world.changeZone(e.zone, e.spawn);
    for (const e of events) {
      if (e.type !== "end") continue;
      this.saveNow();
      const sum = summarize(this.state);
      await this.ui.end({
        minutes: sum.minutes,
        found: this.state.discovered.length,
        total: this.pack.discoveries.length,
        copy: (answers) => {
          logEvent(this.state, "feedback", JSON.stringify(answers));
          this.scheduleSave();
          return playLogText(this.state, BUILD, answers);
        },
      });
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

  arts(): ArtEntry[] {
    return [...this.state.arts].map((id) => {
      const art = this.pack.arts.get(id)!;
      const sense = this.pack.senses.find((s) => art.caps.includes(s.grantedBy));
      const entry: ArtEntry = {
        name: this.t(art.nameKey),
        blurb: this.t(art.blurbKey),
        nodes: art.nodes.map((n) => {
          const node: ArtEntry["nodes"][number] = { name: this.t(n.nameKey), desc: this.t(n.descKey), learned: !!n.cap && this.state.caps.has(n.cap) };
          if (n.needKey) node.need = this.t(n.needKey);
          return node;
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
    return playLogText(this.state, BUILD);
  }
}
