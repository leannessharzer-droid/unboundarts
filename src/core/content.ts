// Loads a content pack, checks it against the schemas and builds lookup tables.
import { ContentPack } from "./schema";
import type {
  RemarkDef, GrowthDef,
  ArtDef, CapDef, CompanionDef, DialogueDef, DiscoveryDef, ItemDef, LeadDef, LocationDef, NameDef, ObjectDef, PuzzleDef, RuleDef, SenseDef, UnlockDef, ZoneDef,
} from "./schema";

export interface Pack {
  raw: ContentPack;
  items: Map<string, ItemDef>;
  caps: Map<string, CapDef>;
  senses: SenseDef[];
  arts: Map<string, ArtDef>;
  unlocks: Map<string, UnlockDef>;
  rules: RuleDef[];
  rulesByTag: Map<string, RuleDef[]>;
  objects: Map<string, ObjectDef>;
  objectsByZone: Map<string, ObjectDef[]>;
  dialogues: Map<string, DialogueDef>;
  puzzles: Map<string, PuzzleDef>;
  zones: Map<string, ZoneDef>;
  locations: Map<string, LocationDef>;
  discoveries: DiscoveryDef[];
  leads: LeadDef[];
  remarks: RemarkDef[];
  growths: GrowthDef[];
  companions: CompanionDef[];
  names: NameDef[];
  strings: Record<string, string>;
}

function index<T extends { id: string }>(list: T[], what: string): Map<string, T> {
  const m = new Map<string, T>();
  for (const x of list) {
    if (m.has(x.id)) throw new Error(`Duplicate ${what} id: ${x.id}`);
    m.set(x.id, x);
  }
  return m;
}

export function loadPack(input: unknown): Pack {
  const raw = ContentPack.parse(input);
  const rulesByTag = new Map<string, RuleDef[]>();
  for (const r of raw.rules) {
    const list = rulesByTag.get(r.tag) ?? [];
    list.push(r);
    rulesByTag.set(r.tag, list);
  }
  const objectsByZone = new Map<string, ObjectDef[]>();
  for (const o of raw.objects) {
    const list = objectsByZone.get(o.zone) ?? [];
    list.push(o);
    objectsByZone.set(o.zone, list);
  }
  index(raw.rules, "rule");
  index(raw.discoveries, "discovery");
  index(raw.leads, "lead");
  index(raw.remarks, "remark");
  index(raw.growths, "growth");
  index(raw.senses, "sense");
  index(raw.companions, "companion");
  index(raw.names, "name");
  return {
    raw,
    items: index(raw.items, "item"),
    caps: index(raw.caps, "capability"),
    senses: raw.senses,
    arts: index(raw.arts, "art"),
    unlocks: index(raw.unlocks, "unlock"),
    rules: raw.rules,
    rulesByTag,
    objects: index(raw.objects, "object"),
    objectsByZone,
    dialogues: index(raw.dialogues, "dialogue"),
    puzzles: index(raw.puzzles, "puzzle"),
    zones: index(raw.zones, "zone"),
    locations: index(raw.locations, "location"),
    discoveries: raw.discoveries,
    leads: raw.leads,
    remarks: raw.remarks,
    growths: raw.growths,
    companions: raw.companions,
    names: raw.names,
    strings: raw.strings,
  };
}

/** Look up a string. Missing keys are loud on purpose so they never ship quietly. */
export function t(pack: Pack, key: string, vars?: Record<string, string | number>): string {
  let s = pack.strings[key];
  if (s === undefined) return `[[${key}]]`;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** The names the player has chosen so far, ready to drop into any string as {id}. */
export function nameVars(pack: Pack, flags: ReadonlySet<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of pack.names) {
    const picked = n.options.find((o) => flags.has(o.flag));
    const value = pack.strings[picked ? picked.key : n.defaultKey] ?? `[[${n.id}]]`;
    out[n.id] = value;
    // {Thrum} is the same name with a capital, for the start of a sentence: "The thrum dives in".
    out[n.id.charAt(0).toUpperCase() + n.id.slice(1)] = value.charAt(0).toUpperCase() + value.slice(1);
  }
  return out;
}
