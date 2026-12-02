// One place for every colour, so the grey box look stays consistent and is easy to replace with real art later.
export const C = {
  grass: "#66715a", grassDark: "#5a654f", grassLight: "#737e65",
  path: "#978a70", pathDark: "#857960",
  yard: "#86847c", yardSeam: "#76746d",
  floor: "#a3927a", floorSeam: "#8f7f69",
  earth: "#6e6258", earthDark: "#5f544b",
  water: "#50707f", waterDark: "#45626f", waterLight: "#7fa0ad",
  race: "#5c544b", raceEdge: "#4a433c",
  wallTop: "#4b4540", wallFace: "#7c7068", wallSeam: "#6a5f58",
  tree: "#3f4d3a", treeLight: "#4d5c46", trunk: "#4a3d33",
  lodge: "#5c4b40", lodgeSeam: "#4c3d34", lodgeFace: "#7d6954",
  void: "#131110",
  roof: "#5e554d", roofSeam: "#514942",
} as const;

// Numbers for the Phaser side.
export const N = {
  ink: 0x1d1a17,
  bone: 0xe9e1d0,
  neutral: 0xb9b3a7, neutralDark: 0x8d877c,
  wood: 0x9a7b5c, woodDark: 0x77603f,
  metal: 0x8f959a, metalDark: 0x6b7176,
  stone: 0x9a968d, stoneDark: 0x77736b,
  cloth: 0xbfb49c, clothDark: 0x9a8f78,
  hesper: 0xb5793f, tam: 0x4f8a8b, player: 0xe9e1d0,
  amber: 0xe7a93e, teal: 0x6fd6c8, violet: 0xb894ee, moss: 0xa9d46f,
  water: 0x50707f, waterLight: 0x86a8b5,
  warn: 0xb5553f,
  dark: 0x0b0a09,
} as const;

export type SenseColour = "amber" | "teal" | "violet" | "moss";
export const SENSE_COLOUR: Record<SenseColour, number> = { amber: N.amber, teal: N.teal, violet: N.violet, moss: N.moss };
