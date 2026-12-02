// Paints the ground of a zone onto a canvas once, from the ground sets. The game then shows it as a single picture.
// Everything that stands, moves or changes is drawn separately by the world scene.
import type { ZoneDef } from "../core/schema";
import { TILE } from "../core/state";
import { GROUND_SETS } from "./art";

// A steady random number from tile coordinates, so the same map always looks the same.
export function rnd(c: number, r: number, i: number): number {
  let h = (c * 374761393 + r * 668265263 + i * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Which made ground each map letter is. Any other letter is the bare ground of the zone: grass outdoors, the dark indoors.
const KIND: Record<string, string> = { p: "path", s: "yard", "~": "water", c: "race", f: "floor", F: "floor", e: "earth" };
// From lowest to highest. Where two kinds meet, the higher one covers.
const ORDER = ["path", "yard", "ditch", "water", "floor", "earth"];
const VOID = "#0b0a09";

/**
 * The ground of a zone. Each drawn tile sits where four map squares meet, half a tile off the map, so every edge
 * between two kinds of ground gets a drawn transition. `wet` says whether the mill race carries water.
 */
export function paintGround(zone: ZoneDef, sheet: CanvasImageSource, wet: boolean): HTMLCanvasElement {
  const cols = zone.rows[0]!.length, rows = zone.rows.length, T = TILE;
  const cv = document.createElement("canvas");
  cv.width = cols * T;
  cv.height = rows * T;
  const g = cv.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = VOID;
  g.fillRect(0, 0, cv.width, cv.height);

  const kindAt = (c: number, r: number): string => {
    const k = KIND[zone.rows[r]?.[c] ?? ""] ?? "";
    return k === "race" ? (wet ? "water" : "ditch") : k;
  };
  const tile = (set: string, mask: number, i: number, j: number) => {
    const block = GROUND_SETS.indexOf(set);
    if (block < 0) return;
    const sx = (mask % 4) * T, sy = block * 4 * T + Math.floor(mask / 4) * T;
    const dx = Math.round((i - 0.5) * T), dy = Math.round((j - 0.5) * T);
    if (mask === 0 || mask === 15) {
      // a tile of one kind of ground can be mirrored without showing a seam, which hides the repeat
      const fx = rnd(i, j, 1) > 0.5 ? -1 : 1, fy = rnd(i, j, 2) > 0.5 ? -1 : 1;
      g.save();
      g.translate(dx + (fx < 0 ? T : 0), dy + (fy < 0 ? T : 0));
      g.scale(fx, fy);
      g.drawImage(sheet, sx, sy, T, T, 0, 0, T, T);
      g.restore();
    } else g.drawImage(sheet, sx, sy, T, T, dx, dy, T, T);
  };

  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const corners = [kindAt(i - 1, j - 1), kindAt(i, j - 1), kindAt(i - 1, j), kindAt(i, j)];
      const kinds = ORDER.filter((k) => corners.includes(k));
      if (!kinds.length) {
        if (!zone.inside) tile("path", 0, i, j); // plain grass
        continue;
      }
      const top = kinds[kinds.length - 1]!;
      // where two kinds of made ground meet, the higher one simply covers: no strip of bare ground between them
      const mine = (k: string) => (kinds.length > 1 ? k !== "" : k === top);
      const mask = (mine(corners[0]!) ? 1 : 0) | (mine(corners[1]!) ? 2 : 0) | (mine(corners[2]!) ? 4 : 0) | (mine(corners[3]!) ? 8 : 0);
      tile(top, mask, i, j);
    }
  }
  return cv;
}

/** A soft pool of light in the dark: clear in the middle, black at the rim. */
export function paintDarkness(size: number, hole: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, hole * 0.35, size / 2, size / 2, hole);
  grad.addColorStop(0, "rgba(11,10,9,0)");
  grad.addColorStop(0.6, "rgba(11,10,9,0.55)");
  grad.addColorStop(1, "rgba(11,10,9,1)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return cv;
}
