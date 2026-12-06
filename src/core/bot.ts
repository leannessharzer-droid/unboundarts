// A bot player. It knows nothing about the intended route.
// It walks to anything it can reach and tries anything the rules allow, in a random order.
// If the bot can always finish, a player can never be stuck for good.
import type { Pack } from "./content";
import { reachableTiles, withinReach } from "./grid";
import { seeded } from "./random";
import { actionsFor, beginAction, finishAction, finishDialogueChoice, finishDialogueNode, finishItemUse, itemUses, pickDialogueNode, type Action } from "./resolver";
import { allHold, applyEffects, arrive, placeAt, TILE, type GameEvent, type GameState } from "./state";

export interface BotResult {
  ended: boolean;
  steps: number;
  trail: string[];
}

function tileOf(s: GameState): [number, number] {
  return [Math.floor(s.x / TILE), Math.floor(s.y / TILE)];
}

function follow(s: GameState, pack: Pack, events: GameEvent[]): void {
  for (const e of events) if (e.type === "goto") {
    placeAt(s, pack, e.zone, e.spawn);
    follow(s, pack, arrive(s, pack));
  }
}

/** Fire the "entered an area" effects for every area the bot can currently walk into. */
function visitAreas(s: GameState, pack: Pack, tiles: Set<string>): void {
  const zone = pack.zones.get(s.zone)!;
  for (const area of zone.areas ?? []) {
    const [c, r, w, h] = area.rect;
    let inside = false;
    for (let row = r; row < r + h && !inside; row++) for (let col = c; col < c + w; col++) if (tiles.has(`${col},${row}`)) { inside = true; break; }
    if (inside) follow(s, pack, applyEffects(s, pack, area.onEnter));
  }
}

type Move = { label: string; run: () => void };

function movesNow(s: GameState, pack: Pack, done: Set<string>, tiles: Set<string>, rnd: () => number): Move[] {
  const moves: Move[] = [];
  for (const o of pack.objectsByZone.get(s.zone) ?? []) {
    const acts = actionsFor(o, s, pack);
    if (!acts.length || !withinReach(o, tiles)) continue;
    s.seen.add(o.id);
    for (const a of acts) {
      moves.push({ label: `${a.rule.id}@${o.id}`, run: () => doAction(s, pack, a, done, rnd) });
    }
  }
  // ways out the player can simply walk into
  const zone = pack.zones.get(s.zone)!;
  for (const exit of zone.exits ?? []) {
    if (!allHold(s, exit.when)) continue;
    const [w, h] = exit.size ?? [1, 1];
    let reachable = false;
    for (let r = exit.at[1]; r < exit.at[1] + h; r++) for (let c = exit.at[0]; c < exit.at[0] + w; c++) if (tiles.has(`${c},${r}`)) reachable = true;
    if (reachable) moves.push({ label: `exit:${zone.id}/${exit.id}`, run: () => {
      placeAt(s, pack, exit.to.zone, exit.to.spawn);
      follow(s, pack, arrive(s, pack));
    } });
  }
  // a creature that can fight: the bot can only open it up the ways a player can (a thorn hedge, or its own note hummed)
  const cr = zone.creature;
  if (cr && allHold(s, cr.when)) {
    const host = cr.thornHost ? pack.objects.get(cr.thornHost) : undefined;
    const thornReady = !!host && (host.states ?? []).some((st) => (st.state === "thorn" || st.state === "both") && allHold(s, st.when));
    const humReady = s.caps.has("cap.tune") && s.flags.has(cr.noteFlag);
    const canOpen = thornReady || humReady;
    const lantern = ["item.lantern", "item.lantern_lensed", "item.lantern_awake"].some((i) => s.items.has(i));
    const set = (f: string) => () => follow(s, pack, applyEffects(s, pack, [{ setFlag: f }]));
    if (s.caps.has("cap.tune") && !s.flags.has(cr.noteFlag)) moves.push({ label: `beast:listen`, run: set(cr.noteFlag) });
    if (canOpen && !s.flags.has(cr.thornFlag)) moves.push({ label: `beast:look`, run: set(cr.thornFlag) });
    if (canOpen && lantern) moves.push({ label: `beast:flare`, run: () => follow(s, pack, applyEffects(s, pack, cr.fledEffects)) });
    if (canOpen && s.flags.has(cr.thornFlag) && s.items.has(cr.treatItem)) {
      moves.push({ label: `beast:treat`, run: () => follow(s, pack, applyEffects(s, pack, [{ take: cr.treatItem }, ...cr.calmEffects])) });
    }
  }
  // a swarm: the bot can only open it the ways a player can (a hum, or smoke), and needs a lantern to flare
  const sw = zone.swarm;
  if (sw && allHold(s, sw.when)) {
    const lantern = ["item.lantern", "item.lantern_lensed", "item.lantern_awake"].some((i) => s.items.has(i));
    const smoke = [...s.items.keys()].find((i) => pack.items.get(i)?.fight === "smoke");
    if (lantern && s.caps.has("cap.tune")) moves.push({ label: `swarm:hum`, run: () => follow(s, pack, applyEffects(s, pack, sw.doneEffects)) });
    if (lantern && smoke) moves.push({ label: `swarm:smoke`, run: () => follow(s, pack, applyEffects(s, pack, [{ take: smoke }, ...sw.doneEffects])) });
  }
  for (const itemId of s.items.keys()) {
    for (const use of itemUses(s, pack, itemId)) {
      moves.push({ label: `use:${use.useId}`, run: () => follow(s, pack, finishItemUse(s, pack, use)) });
    }
  }
  return moves;
}

function doAction(s: GameState, pack: Pack, a: Action, done: Set<string>, rnd: () => number): void {
  const out = beginAction(s, pack, a);
  if (out.kind === "puzzle") {
    follow(s, pack, finishAction(s, pack, a).events);
  }
  else if (out.kind === "dialogue") {
    const { node } = pickDialogueNode(s, pack, out.dialogueId);
    done.add(`talk:${node.id}`);
    // a curious player answers at random
    if (node.choice) follow(s, pack, finishDialogueChoice(s, pack, out.dialogueId, node.id, Math.floor(rnd() * node.choice.options.length)).events);
    follow(s, pack, finishDialogueNode(s, pack, out.dialogueId, node.id));
  } else if (out.kind === "text" || out.kind === "none") follow(s, pack, out.events);
}

/** Play until the toy ends or the step budget runs out. Prefers moves it has not tried in this exact world state. */
export function runBot(s: GameState, pack: Pack, seed: string, maxSteps = 900): BotResult {
  const rnd = seeded(seed);
  const trail: string[] = [];
  const tried = new Map<string, number>();
  const done = new Set<string>();
  let steps = 0;
  while (!s.ended && steps < maxSteps) {
    const zone = pack.zones.get(s.zone)!;
    const tiles = reachableTiles(zone, s, pack, tileOf(s));
    visitAreas(s, pack, tiles);
    const moves = movesNow(s, pack, done, tiles, rnd);
    if (!moves.length) break;
    // Least tried first, ties broken at random. This is a curious player, not a clever one.
    let best = Infinity;
    for (const m of moves) best = Math.min(best, tried.get(m.label) ?? 0);
    const pool = moves.filter((m) => (tried.get(m.label) ?? 0) === best);
    const pick = pool[Math.floor(rnd() * pool.length)]!;
    tried.set(pick.label, (tried.get(pick.label) ?? 0) + 1);
    trail.push(pick.label);
    pick.run();
    steps += 1;
  }
  return { ended: s.ended, steps, trail };
}
