// The content checker. It reads a whole pack and lists everything that would break or disappoint a player.
// It runs in the tests, so a bad piece of content fails loudly before it ever reaches a build.
import type { Cond, Effect } from "./schema";
import type { Pack } from "./content";
import { LEGEND, canReach, exitAt, zoneSize } from "./grid";
import { brewSolvable } from "./puzzles/brew";
import { callSolvable } from "./puzzles/call";
import { grindSolvable } from "./puzzles/grind";
import { mendProblem } from "./puzzles/mend";
import { tuneProblem } from "./puzzles/tune";
import { applyEffects, newGame } from "./state";

export interface Problem {
  where: string;
  what: string;
}

export function validatePack(pack: Pack): Problem[] {
  const problems: Problem[] = [];
  const bad = (where: string, what: string) => problems.push({ where, what });
  const key = (where: string, k: string | undefined) => {
    if (k !== undefined && pack.strings[k] === undefined) bad(where, `missing string "${k}"`);
  };

  const flagsSet = new Set<string>();
  const flagsRead = new Set<string>();
  const itemsGiven = new Set<string>();
  const itemsUsed = new Set<string>();
  const capsGranted = new Set<string>();

  const cond = (where: string, c: Cond) => {
    if ("flag" in c) flagsRead.add(c.flag);
    else if ("notFlag" in c) flagsRead.add(c.notFlag);
    else if ("has" in c) {
      if (!pack.items.has(c.has)) bad(where, `unknown item ${c.has}`);
      itemsUsed.add(c.has);
    } else if ("lacks" in c) {
      if (!pack.items.has(c.lacks)) bad(where, `unknown item ${c.lacks}`);
    } else if ("knows" in c) {
      if (!pack.caps.has(c.knows)) bad(where, `unknown capability ${c.knows}`);
    } else if ("notKnows" in c) {
      if (!pack.caps.has(c.notKnows)) bad(where, `unknown capability ${c.notKnows}`);
    } else if ("used" in c) {
      if (!pack.caps.has(c.used)) bad(where, `unknown capability ${c.used}`);
      else if (!pack.rules.some((r) => r.verb === c.used)) bad(where, `no rule uses ${c.used}`);
    } else if ("inZone" in c) {
      if (!pack.zones.has(c.inZone)) bad(where, `unknown place ${c.inZone}`);
    } else if ("learned" in c) {
      if (![...pack.arts.values()].some((a) => a.nodes.some((n) => n.id === c.learned))) bad(where, `unknown node ${c.learned}`);
    } else if ("skill" in c) {
      if (!pack.arts.has(c.skill)) bad(where, `unknown Art ${c.skill}`);
    }
  };
  const conds = (where: string, list: Cond[] | undefined) => (list ?? []).forEach((c) => cond(where, c));
  const effects = (where: string, list: Effect[] | undefined) => {
    for (const e of list ?? []) {
      if ("setFlag" in e) flagsSet.add(e.setFlag);
      // only a picked thing comes back: a finished project, a choice or a lesson is never undone
      else if ("clearFlag" in e) {
        if (!e.clearFlag.endsWith(".taken")) bad(where, `only a picked thing can come back, not ${e.clearFlag}`);
      } else if ("give" in e) {
        if (!pack.items.has(e.give)) bad(where, `unknown item ${e.give}`);
        itemsGiven.add(e.give);
      } else if ("take" in e) {
        if (!pack.items.has(e.take)) bad(where, `unknown item ${e.take}`);
        itemsUsed.add(e.take);
      } else if ("learnArt" in e) {
        const art = pack.arts.get(e.learnArt);
        if (!art) bad(where, `unknown art ${e.learnArt}`);
        else art.caps.forEach((c) => capsGranted.add(c));
      } else if ("learnCap" in e) {
        if (!pack.caps.has(e.learnCap)) bad(where, `unknown capability ${e.learnCap}`);
        capsGranted.add(e.learnCap);
      } else if ("say" in e) key(where, e.say);
      else if ("goto" in e) {
        const z = pack.zones.get(e.goto.zone);
        if (!z) bad(where, `unknown zone ${e.goto.zone}`);
        else if (!z.spawns[e.goto.spawn]) bad(where, `unknown spawn ${e.goto.zone}/${e.goto.spawn}`);
      }
    }
  };
  const puzzle = (where: string, id: string | undefined, type?: "mend" | "tune" | "grind" | "call" | "brew") => {
    if (id === undefined) return;
    const p = pack.puzzles.get(id);
    if (!p) bad(where, `unknown puzzle ${id}`);
    else if (type && p.type !== type) bad(where, `puzzle ${id} should be a ${type} puzzle`);
  };

  // ---- items ----
  for (const item of pack.items.values()) {
    key(item.id, item.nameKey);
    key(item.id, item.descKey);
    if (item.light) itemsUsed.add(item.id);
    for (const u of item.uses ?? []) {
      itemsUsed.add(item.id);
      conds(`${item.id}/${u.id}`, u.when);
      effects(`${item.id}/${u.id}`, u.effects);
      key(`${item.id}/${u.id}`, u.labelKey);
      key(`${item.id}/${u.id}`, u.doneKey);
      puzzle(`${item.id}/${u.id}`, u.puzzle);
      if (u.dialogue && !pack.dialogues.has(u.dialogue)) bad(`${item.id}/${u.id}`, `unknown dialogue ${u.dialogue}`);
    }
  }

  // ---- capabilities, senses, arts, unlocks ----
  for (const c of pack.caps.values()) {
    key(c.id, c.nameKey);
    key(c.id, c.descKey);
  }
  const tagsOnObjects = new Set<string>();
  for (const o of pack.objects.values()) for (const a of o.affords) tagsOnObjects.add(a.tag);
  for (const sense of pack.senses) {
    key(sense.id, sense.nameKey);
    key(sense.id, sense.descKey);
    if (!pack.caps.has(sense.grantedBy)) bad(sense.id, `unknown capability ${sense.grantedBy}`);
    for (const tag of sense.tags) if (!tagsOnObjects.has(tag)) bad(sense.id, `no object carries the tag ${tag}`);
  }
  for (const art of pack.arts.values()) {
    key(art.id, art.nameKey);
    key(art.id, art.blurbKey);
    for (const c of art.caps) if (!pack.caps.has(c)) bad(art.id, `unknown capability ${c}`);
    // The new activity rule: an Art must give the player something new to do, not only something new to read.
    const givesVerb = art.caps.some((c) => pack.rules.some((r) => r.verb === c));
    if (!givesVerb) bad(art.id, "an Art must unlock a new action");
    if (!pack.senses.some((s) => art.caps.includes(s.grantedBy))) bad(art.id, "an Art must bring a Sense");
    if (!pack.unlocks.has(art.id)) bad(art.id, "an Art needs an unlock card");
    const ids = new Set(art.nodes.map((n) => n.id));
    for (const n of art.nodes) {
      key(n.id, n.nameKey);
      key(n.id, n.descKey);
      if (n.cap && !pack.caps.has(n.cap)) bad(n.id, `unknown capability ${n.cap}`);
      if (!n.cap && !n.ways?.length) bad(n.id, "a node must have a way in");
      for (const w of n.ways ?? []) {
        key(n.id, w.howKey);
        conds(n.id, w.when);
      }
      for (const a of n.after ?? []) if (!ids.has(a)) bad(n.id, `comes after ${a}, which is not in this Art`);
      effects(n.id, n.grants);
      // no fake nodes: a perk must change something the screens really read
      if (n.kind === "perk" && !n.perk && !n.grants?.length) bad(n.id, "a perk must change how something plays");
    }
    // the tree has no loops
    const seen = new Set<string>();
    const walk = (id: string, path: string[]): void => {
      if (path.includes(id)) {
        bad(art.id, `the tree loops through ${id}`);
        return;
      }
      if (seen.has(id)) return;
      seen.add(id);
      for (const a of art.nodes.find((x) => x.id === id)?.after ?? []) walk(a, [...path, id]);
    };
    for (const n of art.nodes) walk(n.id, []);
  }
  for (const u of pack.unlocks.values()) {
    if (u.kind === "art" && !pack.arts.has(u.id)) bad(u.id, "unlock card for an unknown art");
    if (u.kind === "tool" && !pack.caps.has(u.id)) bad(u.id, "unlock card for an unknown capability");
    // The three answers rule. The schema already demands all three keys. This checks the words exist.
    for (const k of [u.titleKey, u.senseKey, u.nowKey, u.whereKey, u.nextKey]) key(u.id, k);
  }

  // ---- rules ----
  const ruleTags = new Set(pack.rules.map((r) => r.tag));
  const senseTags = new Set(pack.senses.flatMap((s) => s.tags));
  for (const r of pack.rules) {
    key(r.id, r.labelKey);
    if (r.verb !== null && !pack.caps.has(r.verb)) bad(r.id, `unknown capability ${r.verb}`);
    if (!tagsOnObjects.has(r.tag)) bad(r.id, `no object carries the tag ${r.tag}`);
    if (r.kind === "puzzle" && !r.puzzleType) bad(r.id, "a puzzle rule must say which interaction it opens");
  }

  // ---- zones ----
  for (const zone of pack.zones.values()) {
    key(zone.id, zone.nameKey);
    const width = zone.rows[0]!.length;
    zone.rows.forEach((row, i) => {
      if (row.length !== width) bad(zone.id, `row ${i} is ${row.length} wide, expected ${width}`);
      for (const ch of row) if (!LEGEND[ch]) bad(zone.id, `row ${i} uses unknown tile "${ch}"`);
    });
    for (const [id, at] of Object.entries(zone.spawns)) {
      const col = Math.floor(at[0]), row = Math.floor(at[1]);
      const ch = zone.rows[row]?.[col];
      if (!ch || !LEGEND[ch]?.walk) bad(zone.id, `spawn ${id} is not on walkable ground`);
      if (exitAt(zone, col, row)) bad(zone.id, `spawn ${id} stands in a way out, so arriving there would send the player straight back`);
    }
    for (const exit of zone.exits ?? []) {
      const where = `${zone.id}/${exit.id}`;
      conds(where, exit.when);
      const [w, h] = exit.size ?? [1, 1];
      if (exit.at[0] < 0 || exit.at[1] < 0 || exit.at[0] + w > width || exit.at[1] + h > zone.rows.length) bad(where, "a way out lies off the map");
      const target = pack.zones.get(exit.to.zone);
      if (!target) bad(where, `unknown zone ${exit.to.zone}`);
      else if (!target.spawns[exit.to.spawn]) bad(where, `unknown spawn ${exit.to.zone}/${exit.to.spawn}`);
    }
    for (const sc of zone.scenery ?? []) conds(`${zone.id} scenery ${sc.art}`, sc.when);
    if (zone.creature) {
      const cr = zone.creature;
      key(cr.id, cr.nameKey);
      conds(cr.id, cr.when);
      effects(cr.id, cr.fledEffects);
      effects(cr.id, cr.calmEffects);
      if (!pack.items.has(cr.treatItem)) bad(cr.id, `unknown item ${cr.treatItem}`);
      itemsUsed.add(cr.treatItem);
      flagsSet.add(cr.thornFlag);
      flagsSet.add(cr.noteFlag);
      flagsRead.add(cr.thornFlag);
      flagsRead.add(cr.noteFlag);
      if (cr.thornHost && !pack.objects.has(cr.thornHost)) bad(cr.id, `unknown object ${cr.thornHost}`);
    }
    if (zone.swarm) {
      const sw = zone.swarm;
      key(sw.id, sw.nameKey);
      conds(sw.id, sw.when);
      effects(sw.id, sw.doneEffects);
      // a swarm is finished with fire: something thrown must burn (the Firebolt is the fallback, not the only way)
      if (![...pack.items.values()].some((i) => i.fight === "throw" && i.burst?.effect === "fire")) bad(sw.id, "nothing to throw burns, for this swarm");
      if (sw.dropItem && !pack.items.has(sw.dropItem)) bad(sw.id, `unknown drop ${sw.dropItem}`);
      for (const sp of sw.spots) if (!pack.items.has(sp.item)) bad(sw.id, `unknown spot item ${sp.item}`);
      // a drop and a floor spot both put the thing in the Bag
      if (sw.dropItem) { itemsUsed.add(sw.dropItem); itemsGiven.add(sw.dropItem); }
      for (const sp of sw.spots) { itemsUsed.add(sp.item); itemsGiven.add(sp.item); }
    }
    for (const a of zone.areas ?? []) effects(`${zone.id}/${a.id}`, a.onEnter);
    if (zone.raceFlag) flagsRead.add(zone.raceFlag);
    for (const cameo of zone.cameos ?? []) {
      flagsRead.add(cameo.onFlag);
      for (const [x, y] of [cameo.from, cameo.to]) {
        if (x < 0 || y < 0 || y >= zone.rows.length || x >= zone.rows[0]!.length) bad(`${zone.id} cameo ${cameo.onFlag}`, "a cameo starts or ends off the map");
      }
    }
  }
  if (!pack.zones.get(pack.raw.start.zone)?.spawns[pack.raw.start.spawn]) bad("start", "the starting spawn does not exist");

  // ---- locations ----
  for (const loc of pack.locations.values()) {
    key(loc.id, loc.nameKey);
    flagsRead.add(loc.seenFlag);
  }

  // ---- objects ----
  for (const o of pack.objects.values()) {
    const zone = pack.zones.get(o.zone);
    if (!zone) {
      bad(o.id, `unknown zone ${o.zone}`);
      continue;
    }
    const { cols, rows } = zoneSize(zone);
    if (o.at[0] < 0 || o.at[1] < 0 || o.at[0] >= cols || o.at[1] >= rows) bad(o.id, "placed outside its zone");
    if (o.loc && !pack.locations.has(o.loc)) bad(o.id, `unknown location ${o.loc}`);
    key(o.id, o.look.labelKey);
    conds(o.id, o.visibleWhen);
    for (const st of o.states ?? []) {
      conds(o.id, st.when);
      key(o.id, st.labelKey);
    }
    if (o.affords.length === 0) bad(o.id, "an object with nothing to do is clutter");
    for (const a of o.affords) {
      const where = `${o.id}/${a.tag}`;
      if (!ruleTags.has(a.tag) && !senseTags.has(a.tag)) bad(where, "no rule or Sense answers this tag");
      conds(where, a.when);
      conds(where, a.requires?.when);
      key(where, a.requires?.missingKey);
      for (const v of a.text ?? []) {
        conds(where, v.when);
        key(where, v.key);
      }
      effects(where, a.effects);
      key(where, a.doneKey);
      key(where, a.labelKey);
      for (const r of pack.rulesByTag.get(a.tag) ?? []) {
        if (r.kind === "puzzle") {
          if (!a.puzzle) bad(where, "needs a puzzle");
          puzzle(where, a.puzzle, r.puzzleType);
        }
        if (r.kind === "talk" && !pack.dialogues.has(a.dialogue ?? "")) bad(where, `unknown dialogue ${a.dialogue}`);
        if ((r.kind === "look" || r.kind === "take") && !(a.text && a.text.length)) bad(where, "needs words");
        if (r.kind === "look" && a.text && a.text[a.text.length - 1]!.when?.length) bad(where, "the last look text must have no condition, so there is always something to say");
      }
    }
  }

  // ---- dialogues ----
  for (const d of pack.dialogues.values()) {
    key(d.id, d.speakerKey);
    const last = d.nodes[d.nodes.length - 1]!;
    if (last.when?.length) bad(d.id, "the last node must have no condition, so the speaker always has something to say");
    for (const n of d.nodes) {
      conds(`${d.id}/${n.id}`, n.when);
      effects(`${d.id}/${n.id}`, n.effects);
      puzzle(`${d.id}/${n.id}`, n.puzzle);
      [...n.lines, ...(n.afterLines ?? [])].forEach((k) => key(`${d.id}/${n.id}`, k));
      for (const [i, o] of (n.choice?.options ?? []).entries()) {
        const where = `${d.id}/${n.id}/choice ${i + 1}`;
        key(where, o.labelKey);
        (o.lines ?? []).forEach((k) => key(where, k));
        effects(where, o.effects);
      }
    }
  }

  // ---- puzzles ----
  for (const p of pack.puzzles.values()) {
    key(p.id, p.titleKey);
    if (p.type === "mend") {
      const why = mendProblem(p);
      if (why) bad(p.id, why);
      for (const part of p.steps.flatMap((s) => (s.kind === "fit" ? s.parts : []))) {
        if (part.item) {
          if (!pack.items.has(part.item)) bad(p.id, `unknown item ${part.item}`);
          itemsUsed.add(part.item);
        }
      }
    } else if (p.type === "tune") {
      const why = tuneProblem(p);
      if (why) bad(p.id, why);
    } else if (p.type === "grind") {
      if (!grindSolvable(p)) bad(p.id, "this grind cannot be finished with a plain hold and release");
    } else if (p.type === "call") {
      if (!callSolvable(p)) bad(p.id, "a patient player could not finish this call");
    } else if (p.type === "brew") {
      const proof = brewSolvable(p);
      if (!proof.careful) bad(p.id, "a careful player could not make a fine remedy");
      if (!proof.careless) bad(p.id, "a careless player could be stuck at the bench");
      if (!pack.items.has(p.herb)) bad(p.id, `unknown item ${p.herb}`);
      flagsSet.add(p.fineFlag);
    }
  }

  // ---- companions and chosen names ----
  for (const c of pack.companions) {
    conds(c.id, c.when);
    for (const tag of c.perksAt) if (!tagsOnObjects.has(tag)) bad(c.id, `no object carries the tag ${tag}`);
  }
  for (const n of pack.names) {
    key(n.id, n.defaultKey);
    for (const o of n.options) {
      key(n.id, o.key);
      flagsRead.add(o.flag);
    }
  }
  // Every {name} used in a string must be a name the pack defines, or a value the code passes in.
  const known = new Set([...pack.names.flatMap((n) => [n.id, n.id.charAt(0).toUpperCase() + n.id.slice(1)]), "name", "places", "n", "why", "use", "look", "heat", "node", "level", "art", "build", "minutes", "found", "total", "left", "item"]);
  for (const [k, text] of Object.entries(pack.strings)) {
    for (const m of text.matchAll(/\{([a-z]+)\}/g)) if (!known.has(m[1]!)) bad(k, `uses {${m[1]}} but nothing fills it in`);
  }
  // ---- discoveries and leads ----
  for (const d of pack.discoveries) {
    key(d.id, d.nameKey);
    conds(d.id, d.when);
  }
  for (const r of pack.remarks) {
    key(r.id, r.speakerKey);
    key(r.id, r.key);
    conds(r.id, r.when);
  }
  for (const g of pack.growths) {
    if (!pack.zones.has(g.zone)) bad(g.id, `unknown zone ${g.zone}`);
    conds(g.id, g.when);
    effects(g.id, g.effects);
    // it happens once: it must set a flag that its own condition waits on not being set
    // or it puts back something that was picked, which waits on the picking again (a regrowth, D73)
    const once = g.effects.some((e) => "setFlag" in e && g.when.some((c) => "notFlag" in c && c.notFlag === e.setFlag));
    const regrow = g.effects.some((e) => "clearFlag" in e && g.when.some((c) => "flag" in c && c.flag === e.clearFlag));
    if (!once && !regrow) bad(g.id, "a growth must set a flag its condition waits on, so it happens only once");
    if (g.effects.some((e) => "goto" in e || "end" in e)) bad(g.id, "a growth cannot move the player or end the game");
  }
  for (const l of pack.leads) {
    key(l.id, l.leadKey);
    l.hints.forEach((h) => key(l.id, h));
    conds(l.id, l.doneWhen);
  }

  // ---- cross checks ----
  for (const f of flagsRead) if (!flagsSet.has(f)) bad(f, "this flag is checked but nothing ever sets it");
  for (const f of flagsSet) if (!flagsRead.has(f)) bad(f, "this flag is set but nothing ever checks it");
  // a thing with a job in a fight is used there (D74)
  for (const i of pack.items.values()) if (i.fight) itemsUsed.add(i.id);
  for (const i of pack.items.values()) if ((i.fight === "throw") !== !!i.burst) bad(i.id, "a thrown thing needs a burst, and only a thrown thing has one");
  for (const item of pack.items.keys()) {
    if (!itemsGiven.has(item)) bad(item, "nothing in the game gives this item");
    if (!itemsUsed.has(item)) bad(item, "this item has no practical use");
  }
  for (const c of pack.caps.keys()) if (!capsGranted.has(c)) bad(c, "nothing in the game teaches this");

  // The three lives rule: a key place must answer to at least three different kinds of attention.
  for (const loc of pack.locations.values()) {
    if (!loc.key) continue;
    const verbs = new Set<string>();
    for (const o of pack.objects.values()) {
      if (o.loc !== loc.id) continue;
      for (const a of o.affords) for (const r of pack.rulesByTag.get(a.tag) ?? []) if (r.verb) verbs.add(r.verb);
    }
    if (verbs.size < 3) bad(loc.id, `a key place needs three lives, this one has ${verbs.size}`);
  }

  // Every object must be reachable once the whole world is open. Catches things walled off by mistake.
  const open = newGame(pack);
  for (const f of flagsSet) open.flags.add(f);
  for (const o of pack.objects.values()) {
    const zone = pack.zones.get(o.zone);
    if (!zone) continue;
    const from = Object.values(zone.spawns)[0];
    if (!from) {
      bad(zone.id, "a zone needs at least one spawn");
      continue;
    }
    if (!canReach(o, zone, open, pack, [Math.floor(from[0]), Math.floor(from[1])])) bad(o.id, "the player can never get close enough to use this");
  }
  // Applying nothing must not throw. A cheap check that the pack is at least self consistent.
  applyEffects(newGame(pack), pack, []);
  return problems;
}
