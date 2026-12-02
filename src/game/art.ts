// The art of the world: the ground sets and every standing or lying thing.
// Both sheets and their table are written by tools/bake_art.py from the pictures in art/world. Nothing is drawn here.
import table from "../assets/world/world.json";
import groundUrl from "../assets/world/ground.png";
import thingsUrl from "../assets/world/things.png";

/** Where a picture sits on the things sheet, and the point of it that stands on its spot on the map. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  footX: number;
  footY: number;
}

export const ART_TILE: number = table.tile;
/** The ground sets in the order they are stacked on the ground sheet, one block of sixteen tiles each. */
export const GROUND_SETS: string[] = table.ground;
export const GROUND_URL: string = groundUrl;
export const THINGS_URL: string = thingsUrl;

const FRAMES = table.frames as unknown as Record<string, [number, number, number, number, number, number]>;
const ANIMS = table.anims as Record<string, { frames: number; fps: number }>;

export function frameNames(): string[] {
  return Object.keys(FRAMES);
}

export function frame(name: string): Frame | undefined {
  const f = FRAMES[name];
  return f ? { x: f[0], y: f[1], w: f[2], h: f[3], footX: f[4], footY: f[5] } : undefined;
}

/** Is there any picture at all for this art name, in any state. */
export function hasArt(art: string): boolean {
  return Object.keys(FRAMES).some((k) => k === art || k.startsWith(`${art}@`)) || Object.keys(ANIMS).some((k) => k === art || k.startsWith(`${art}@`));
}

/**
 * The picture for a thing right now. A thing in a state shows "art@state" if that was drawn, and plain "art" if not.
 * A moving picture picks its frame from the clock. Returns nothing when there is no picture for this state at all.
 */
export function pictureOf(art: string, state: string, timeMs: number): string | undefined {
  for (const key of state ? [`${art}@${state}`, art] : [art]) {
    const anim = ANIMS[key];
    if (anim) return `${key}#${Math.floor((timeMs / 1000) * anim.fps) % anim.frames}`;
    if (FRAMES[key]) return key;
  }
  return undefined;
}
