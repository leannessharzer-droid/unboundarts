// The art the game can show: one sheet per character and one face per person who talks.
// The sheets and their table are written by tools/pack_sprites.py. Nothing here is drawn by hand in code.
import manifest from "../assets/sprites/sprites.json";
import hesper from "../assets/sprites/hesper.png";
import player from "../assets/sprites/player.png";
import tam from "../assets/sprites/tam.png";
import thrum from "../assets/sprites/thrum.png";
import wren from "../assets/sprites/wren.png";
import corin from "../assets/sprites/corin.png";
import pell from "../assets/sprites/pell.png";
import ivy from "../assets/sprites/ivy.png";
import thornback from "../assets/sprites/thornback.png";
import portraitHesper from "../assets/sprites/portrait_hesper.png";
import portraitTam from "../assets/sprites/portrait_tam.png";

export interface SheetInfo {
  w: number; // one frame, in pixels
  h: number;
  cols: number; // frames across the sheet
  foot: number; // the row the feet stand on, so every character meets the ground at the same place
  top: number;
  anims: Record<string, { row: number; frames: number }>;
}

export const SHEETS: Record<string, SheetInfo> = manifest;
export const SHEET_URL: Record<string, string> = { hesper, player, tam, thrum, wren, thornback, corin, pell, ivy };
export const PORTRAIT_URL: Record<string, string> = { hesper: portraitHesper, tam: portraitTam };

export const FACING = ["south", "west", "north", "east"] as const; // the game's facing numbers: 0 down, 1 left, 2 up, 3 right

/** The frame number inside a sheet for an animation, a facing and a moment in time. Falls back to standing still. */
export function frameOf(sheet: string, anim: string, facing: number, frame: number): number {
  const info = SHEETS[sheet]!;
  const dir = FACING[facing] ?? "south";
  const a = info.anims[`${anim}.${dir}`] ?? info.anims[`${anim}.south`] ?? info.anims[`stand.${dir}`] ?? info.anims["stand.south"]!;
  return a.row * info.cols + (((Math.floor(frame) % a.frames) + a.frames) % a.frames);
}

export function hasAnim(sheet: string, anim: string, facing: number): boolean {
  return !!SHEETS[sheet]?.anims[`${anim}.${FACING[facing] ?? "south"}`];
}
