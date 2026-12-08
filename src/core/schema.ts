// Content schemas. Every piece of content is plain data checked here.
// This file and everything under src/core has no graphics code at all.
import { z } from "zod";

const Id = z.string().regex(/^[a-z0-9_.]+$/, "ids are lower case with dots and underscores");
const Key = z.string().min(1); // a string table key

// ---- conditions: plain typed data, no scripting language ----
export const Cond = z.union([
  z.strictObject({ flag: Id }),
  z.strictObject({ notFlag: Id }),
  z.strictObject({ has: Id, count: z.number().int().positive().optional() }),
  z.strictObject({ lacks: Id }),
  z.strictObject({ knows: Id }),
  z.strictObject({ notKnows: Id }),
  z.strictObject({ used: Id, things: z.number().int().positive() }), // a verb used on this many different things
  z.strictObject({ learned: Id }), // a node of an Art's tree
  z.strictObject({ inZone: Id }), // the player is in this place right now
  z.strictObject({ skill: Id, atLeast: z.number().int().min(2).max(100) }), // an Art has reached this level (D68)
]);
export type Cond = z.infer<typeof Cond>;

// ---- effects ----
export const Effect = z.union([
  z.strictObject({ setFlag: Id }),
  z.strictObject({ clearFlag: Id }), // a thing that comes back: picked greywort regrowing (D73)
  z.strictObject({ give: Id, count: z.number().int().positive().optional() }),
  z.strictObject({ take: Id, count: z.number().int().positive().optional() }),
  z.strictObject({ learnArt: Id }),
  z.strictObject({ learnCap: Id }),
  z.strictObject({ say: Key }),
  z.strictObject({ goto: z.strictObject({ zone: Id, spawn: Id }) }),
  z.strictObject({ end: z.literal(true) }),
]);
export type Effect = z.infer<typeof Effect>;

const Variant = z.strictObject({ when: z.array(Cond).optional(), key: Key });

// ---- items ----
export const ItemDef = z.strictObject({
  id: Id,
  nameKey: Key,
  descKey: Key,
  light: z.number().optional(), // how far it lights a dark place, in pixels
  renewable: z.boolean().optional(),
  fight: z.enum(["throw", "heal"]).optional(), // what it does in a fight: throw it (D80), or heal gives back a heart (D78)
  icon: z.string().max(4).optional(), // shown on a fight button
  burst: z.strictObject({ effect: z.enum(["fire", "stun"]), radius: z.number().min(8).max(80) }).optional(), // a thrown thing: what it does where it lands
  uses: z
    .array(
      z.strictObject({
        id: Id,
        when: z.array(Cond),
        labelKey: Key,
        puzzle: Id.optional(),
        dialogue: Id.optional(), // talk to the thing itself: an awakened lantern answers
        effects: z.array(Effect),
        doneKey: Key.optional(),
      }),
    )
    .optional(),
});
export type ItemDef = z.infer<typeof ItemDef>;

// ---- capabilities (verbs), senses, arts ----
export const CapDef = z.strictObject({ id: Id, nameKey: Key, descKey: Key });
export type CapDef = z.infer<typeof CapDef>;

export const SenseDef = z.strictObject({
  id: Id,
  nameKey: Key,
  descKey: Key,
  grantedBy: Id, // a capability
  tags: z.array(Id).min(1),
  colour: z.enum(["amber", "teal", "violet", "moss"]),
});
export type SenseDef = z.infer<typeof SenseDef>;

// A node of an Art's tree. It is learned the moment one of its ways in holds and every node it comes after is learned.
// Ways in are use, a teacher, a clue or a deed: each says how in plain words once the node is in view (D56).
export const NodeDef = z.strictObject({
  id: Id,
  nameKey: Key,
  descKey: Key,
  kind: z.enum(["action", "perk", "knowledge"]),
  after: z.array(Id).max(3).optional(), // nodes that must be learned first: at most three, so the tree never becomes admin
  cap: Id.optional(), // learned when the player knows this capability
  ways: z.array(z.strictObject({ when: z.array(Cond).min(1), howKey: Key })).optional(),
  grants: z.array(Effect).optional(),
  perk: z.enum(["mend_steady", "tune_ear", "brew_hand"]).optional(), // a change to how a hands on screen plays
  silhouette: z.boolean().optional(), // one step away, it shows as a shape with its name hidden
});
export type NodeDef = z.infer<typeof NodeDef>;

export const ArtDef = z.strictObject({
  id: Id,
  nameKey: Key,
  blurbKey: Key,
  caps: z.array(Id),
  nodes: z.array(NodeDef),
});
export type ArtDef = z.infer<typeof ArtDef>;

// Every unlock must answer three questions: what now, where, what next.
// Something a companion says by itself when its moment comes, once. It points at things already in reach, never hands
// out an unlock and never sets an errand (the master plan's "leads, not timers").
export const RemarkDef = z.strictObject({
  id: Id,
  speakerKey: Key,
  when: z.array(Cond).min(1),
  key: Key,
});
export type RemarkDef = z.infer<typeof RemarkDef>;

/** Something that changes while the player is away: it happens the next time they arrive in the zone (D61). */
export const GrowthDef = z.strictObject({
  id: Id,
  zone: Id,
  when: z.array(Cond).min(1),
  effects: z.array(Effect).min(1),
});
export type GrowthDef = z.infer<typeof GrowthDef>;

export const UnlockDef = z.strictObject({
  id: Id, // an art id or a capability id
  kind: z.enum(["art", "tool", "friend"]),
  titleKey: Key,
  senseKey: Key.optional(),
  nowKey: Key,
  whereKey: Key,
  nextKey: Key,
});
export type UnlockDef = z.infer<typeof UnlockDef>;

// ---- rules: a verb meets a tag ----
export const RuleDef = z.strictObject({
  id: Id,
  tag: Id,
  verb: Id.nullable(), // null means anybody can do it
  kind: z.enum(["look", "take", "talk", "puzzle", "instant", "go"]),
  puzzleType: z.enum(["mend", "tune", "grind", "call", "brew"]).optional(), // which hands on interaction a puzzle rule opens
  labelKey: Key,
  priority: z.number().int(),
});
export type RuleDef = z.infer<typeof RuleDef>;

// ---- objects in the world ----
const Look = z.strictObject({
  // How it sits in the world: a person, a thing that stands on the ground, a thing lying flat on it or a thing on a wall.
  shape: z.enum(["npc", "stand", "flat", "wall"]),
  labelKey: Key.optional(),
  // What kind of thing it is, where that changes how it behaves on screen: a wheel turns, an oven smokes, a gap has eyes.
  special: z.enum(["wheel", "door", "lever", "hatch", "millstone", "pump", "chime", "ladder", "bench", "oven", "gap", "drain", "sack", "sign", "herb", "stillbench"]).optional(),
  sprite: Id.optional(), // a person or creature: drawn from a character sheet
  art: Id.optional(), // a thing: drawn from the art table. Its states pick the picture, as "art@state"
  artAt: z.tuple([z.number(), z.number()]).optional(), // where the picture's foot point goes, in tiles. Default: the middle of the thing's bottom edge
});
export type Look = z.infer<typeof Look>;

export const Afford = z.strictObject({
  tag: Id,
  when: z.array(Cond).optional(),
  text: z.array(Variant).optional(),
  requires: z.strictObject({ when: z.array(Cond), missingKey: Key }).optional(),
  puzzle: Id.optional(),
  dialogue: Id.optional(),
  effects: z.array(Effect).optional(),
  doneKey: Key.optional(),
  labelKey: Key.optional(),
});
export type Afford = z.infer<typeof Afford>;

export const ObjectDef = z.strictObject({
  id: Id,
  zone: Id,
  loc: Id.optional(),
  at: z.tuple([z.number(), z.number()]), // tile coordinates of the top left tile
  size: z.tuple([z.number(), z.number()]).optional(), // in tiles, default 1 by 1
  solid: z.boolean().optional(), // default true
  anchor: z.tuple([z.number(), z.number()]).optional(), // interaction point in tile space
  reach: z.number().optional(),
  look: Look,
  states: z.array(z.strictObject({ when: z.array(Cond), labelKey: Key.optional(), state: z.string().optional() })).optional(),
  visibleWhen: z.array(Cond).optional(),
  note: z.number().optional(), // the pitch this thing hums at, in Hz
  affords: z.array(Afford),
});
export type ObjectDef = z.infer<typeof ObjectDef>;

// ---- dialogue ----
// A conversation runs in a fixed order: the lines, then a choice if there is one (the picked option speaks and
// applies its effects), then a hands on lesson if there is one, then the effects, then the closing lines.
export const DialogueChoice = z.strictObject({
  options: z
    .array(z.strictObject({ labelKey: Key, effects: z.array(Effect).optional(), lines: z.array(Key).optional() }))
    .min(2)
    .max(4),
});
export type DialogueChoice = z.infer<typeof DialogueChoice>;

export const DialogueDef = z.strictObject({
  id: Id,
  speakerKey: Key,
  portrait: Id.optional(), // a face from the portrait table
  nodes: z
    .array(
      z.strictObject({
        id: Id,
        when: z.array(Cond).optional(),
        lines: z.array(Key).min(1),
        choice: DialogueChoice.optional(),
        puzzle: Id.optional(),
        effects: z.array(Effect).optional(),
        afterLines: z.array(Key).optional(),
      }),
    )
    .min(1),
});
export type DialogueDef = z.infer<typeof DialogueDef>;

// ---- puzzles: the hands on interactions ----
export const MendShape = z.enum(["cog", "pin", "pane", "shutter", "ring", "wick", "lens", "arm", "spring"]);
export type MendShape = z.infer<typeof MendShape>;

/** 1 is learning it. 5 is everything at once. */
export const Tier = z.number().int().min(1).max(5);

// Mend at the bench (D67): a repair is two to four hands on steps with tools. See src/core/puzzles/mend.ts.
export const MendStep = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("unscrew"), screws: z.number().int().min(2).max(6), rusted: z.array(z.number().int().min(0)).optional() }),
  z.strictObject({ kind: z.literal("clean"), spots: z.number().int().min(1).max(4) }),
  z.strictObject({ kind: z.literal("shape") }),
  z.strictObject({ kind: z.literal("fit"), parts: z.array(z.strictObject({ shape: MendShape, item: Id.optional() })).min(1).max(4) }),
  z.strictObject({ kind: z.literal("bind"), waves: z.number().min(1).max(4) }),
]);
export type MendStep = z.infer<typeof MendStep>;

export const MendPuzzle = z.strictObject({
  id: Id,
  type: z.literal("mend"),
  titleKey: Key,
  tier: Tier,
  steps: z.array(MendStep).min(2).max(4),
  fineFlag: Id.optional(), // set when the mend comes out fine: it works better
  patchFlag: Id.optional(), // set when a slip made it a patched mend: it works differently
});
export type MendPuzzle = z.infer<typeof MendPuzzle>;

// Cracked Song (D64): the thing sings a short tune built round its own note. Where its own note should be, one comes out cracked.
// Find it, then sing the tune back with that note made whole.
export const TunePuzzle = z.strictObject({
  id: Id,
  type: z.literal("tune"),
  titleKey: Key,
  tier: Tier,
  key: z.number(), // the thing's own note, in Hz
  cracks: z.number().int().min(1).max(2).default(1),
  notes: z.number().int().min(3).max(8).optional(), // how long the tune is; by default it grows with the tier
});
export type TunePuzzle = z.infer<typeof TunePuzzle>;

// Grind: feather a valve so grain falls at the right rate. Too much chokes the stones for a moment. Nothing is lost.
export const GrindPuzzle = z.strictObject({
  id: Id,
  type: z.literal("grind"),
  titleKey: Key,
  band: z.tuple([z.number(), z.number()]), // the good flow, low and high, each 0 to 1
  fillMs: z.number(), // time in the good band needed to fill the bag
});
export type GrindPuzzle = z.infer<typeof GrindPuzzle>;

// Call: hold a note a living thing likes while it creeps closer. Its note wanders, so the player follows it.
export const CallPuzzle = z.strictObject({
  id: Id,
  type: z.literal("call"),
  titleKey: Key,
  low: z.number(), // range in Hz
  high: z.number(),
  note: z.number(), // the note it likes, in Hz
  start: z.number(), // where the player's hum starts
  wanderCents: z.number(), // how far its note drifts either side
  wanderMs: z.number(), // how long one full drift takes
  toleranceCents: z.number(),
  needMs: z.number(), // time in tune needed to bring it all the way out
  from: z.tuple([z.number(), z.number()]), // where it starts, in tile space of the zone the player stands in
  to: z.tuple([z.number(), z.number()]), // where it ends up
  sprite: Id,
});
export type CallPuzzle = z.infer<typeof CallPuzzle>;

// Brew: the apothecary bench. Crush a herb, pour a measure, warm it and take it off at the right colour.
export const BrewPuzzle = z.strictObject({
  id: Id,
  type: z.literal("brew"),
  titleKey: Key,
  herb: Id, // the item shown in the mortar. The afford's effects take it.
  crush: z.tuple([z.number().int(), z.number().int()]), // strokes for a paste: the first that counts, the last before it runs
  pour: z.tuple([z.number(), z.number()]), // the marks on the jug, each 0 to 1
  readyAt: z.number(), // the colour to take it off at, 0 green to 1 gold
  window: z.number(), // how wide the right colour is
  fineFlag: Id, // set when the brew is careful: a paste, the measure and gold
});
export type BrewPuzzle = z.infer<typeof BrewPuzzle>;

export const PuzzleDef = z.discriminatedUnion("type", [MendPuzzle, TunePuzzle, GrindPuzzle, CallPuzzle, BrewPuzzle]);
export type PuzzleDef = z.infer<typeof PuzzleDef>;

// ---- zones: linked maps written as text blueprints ----
export const ZoneDef = z.strictObject({
  id: Id,
  nameKey: Key,
  rows: z.array(z.string()).min(1),
  spawns: z.record(Id, z.tuple([z.number(), z.number()])),
  inside: z.boolean().optional(), // a room: beyond its floor there is only the dark
  dark: z.number().min(0).max(1).optional(), // how dark it is without a light, 0 to 1
  raceFlag: Id.optional(), // the mill race carries water once this flag is set
  // A creature that can fight, while its conditions hold. Its rules live in src/core/creature.ts.
  creature: z
    .strictObject({
      id: Id,
      nameKey: Key,
      sprite: Id,
      at: z.tuple([z.number(), z.number()]), // its home, in tiles
      thornHost: Id.optional(), // the object whose thorn graft catches a charge
      when: z.array(Cond),
      fledEffects: z.array(Effect), // driven off with three flares
      calmEffects: z.array(Effect), // treated while it was open
      treatItem: Id, // what treating it needs and uses
      thornFlag: Id, // set by looking at it while it is open: you see what is wrong with it
      noteFlag: Id, // set by looking at it once you know Resonance: you hear its note
    })
    .optional(),
  // A swarm that fights for the light: wickmoths (D74). Its rules live in src/core/swarm.ts.
  swarm: z
    .strictObject({
      id: Id,
      nameKey: Key,
      at: z.tuple([z.number(), z.number()]), // the nest, in tiles
      waves: z
        .array(z.strictObject({ count: z.number().int().min(0).max(12), darters: z.number().int().min(1).max(3), mother: z.boolean().optional() }))
        .min(1)
        .optional(), // left out: the default three waves (D77)
      when: z.array(Cond),
      doneEffects: z.array(Effect), // every moth sent off
      dropItem: Id.optional(), // what a moth sent off by fire sometimes leaves on the floor (D80)
      spots: z.array(z.strictObject({ item: Id, at: z.tuple([z.number(), z.number()]), regrowMs: z.number().min(1000) })).default([]), // things that grow on the floor during the fight, to pick up by walking over them
    })
    .optional(),
  // A way out that the player simply walks into: a doorway, a gap in a fence. Its tiles can be walked on only while it is open.
  exits: z
    .array(
      z.strictObject({
        id: Id,
        at: z.tuple([z.number().int(), z.number().int()]), // top left tile
        size: z.tuple([z.number().int().positive(), z.number().int().positive()]).optional(), // in tiles, default 1 by 1
        to: z.strictObject({ zone: Id, spawn: Id }),
        face: z.number().int().min(0).max(3).optional(), // which way the player faces on arrival
        when: z.array(Cond).optional(),
      }),
    )
    .optional(),
  // Pictures that stand in the world and do nothing: a building, a fence. Things the player can use are objects, not scenery.
  scenery: z
    .array(
      z.strictObject({
        art: Id,
        at: z.tuple([z.number(), z.number()]), // where the picture's foot point goes, in tiles
        span: z.number().int().positive().optional(), // repeat it this many times, one tile apart, to the right
        flat: z.boolean().optional(), // lies on the ground, under everything that stands
        when: z.array(Cond).optional(),
      }),
    )
    .optional(),
  // Something seen once, at the moment a flag is set: a creature darting from one spot to another. Tile coordinates.
  cameos: z
    .array(z.strictObject({ onFlag: Id, sprite: Id, from: z.tuple([z.number(), z.number()]), to: z.tuple([z.number(), z.number()]), ms: z.number().positive() }))
    .optional(),
  areas: z
    .array(
      z.strictObject({
        id: Id,
        rect: z.tuple([z.number(), z.number(), z.number(), z.number()]), // col, row, width, height in tiles
        onEnter: z.array(Effect).optional(),
      }),
    )
    .optional(),
});
export type ZoneDef = z.infer<typeof ZoneDef>;

export const LocationDef = z.strictObject({ id: Id, nameKey: Key, seenFlag: Id, key: z.boolean().optional() });
export type LocationDef = z.infer<typeof LocationDef>;

export const DiscoveryDef = z.strictObject({
  id: Id,
  size: z.enum(["small", "medium", "major"]),
  nameKey: Key,
  when: z.array(Cond).min(1),
});
export type DiscoveryDef = z.infer<typeof DiscoveryDef>;

export const LeadDef = z.strictObject({
  id: Id,
  doneWhen: z.array(Cond).min(1),
  leadKey: Key,
  hints: z.tuple([Key, Key, Key]), // nudge, area, explicit
});
export type LeadDef = z.infer<typeof LeadDef>;

// A companion walks with the player while its conditions hold.
export const CompanionDef = z.strictObject({
  id: Id,
  sprite: Id,
  when: z.array(Cond).min(1),
  perksAt: z.array(Id), // tags it runs toward and points out
});
export type CompanionDef = z.infer<typeof CompanionDef>;

// A name the player chose. Any string can use it as {id}. The first option whose flag is set wins.
export const NameDef = z.strictObject({
  id: z.string().regex(/^[a-z]+$/),
  defaultKey: Key,
  options: z.array(z.strictObject({ flag: Id, key: Key })).min(1),
});
export type NameDef = z.infer<typeof NameDef>;

export const ContentPack = z.strictObject({
  id: Id,
  start: z.strictObject({ zone: Id, spawn: Id }),
  items: z.array(ItemDef),
  caps: z.array(CapDef),
  senses: z.array(SenseDef),
  arts: z.array(ArtDef),
  unlocks: z.array(UnlockDef),
  rules: z.array(RuleDef),
  objects: z.array(ObjectDef),
  dialogues: z.array(DialogueDef),
  puzzles: z.array(PuzzleDef),
  zones: z.array(ZoneDef),
  locations: z.array(LocationDef),
  discoveries: z.array(DiscoveryDef),
  leads: z.array(LeadDef),
  remarks: z.array(RemarkDef).default([]),
  growths: z.array(GrowthDef).default([]),
  companions: z.array(CompanionDef),
  names: z.array(NameDef),
  strings: z.record(z.string(), z.string()),
});
export type ContentPack = z.infer<typeof ContentPack>;
