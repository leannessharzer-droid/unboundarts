// Paints the ground of a zone onto a canvas once. The game then shows it as a single picture.
// Everything that moves or changes is drawn separately by the world scene.
import type { ZoneDef } from "../core/schema";
import { TILE } from "../core/state";
import { C } from "./palette";

export const GROUND_SCALE = 2; // painted at twice the size so it stays sharp at the camera's zoom

// A steady random number from tile coordinates, so the same map always looks the same.
function rnd(c: number, r: number, i: number): number {
  let h = (c * 374761393 + r * 668265263 + i * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function at(zone: ZoneDef, c: number, r: number): string {
  return zone.rows[r]?.[c] ?? "x";
}

export function paintGround(zone: ZoneDef): HTMLCanvasElement {
  const cols = zone.rows[0]!.length, rows = zone.rows.length;
  const cv = document.createElement("canvas");
  cv.width = cols * TILE * GROUND_SCALE;
  cv.height = rows * TILE * GROUND_SCALE;
  const g = cv.getContext("2d")!;
  g.scale(GROUND_SCALE, GROUND_SCALE);
  const T = TILE;

  const grass = (x: number, y: number, c: number, r: number) => {
    g.fillStyle = C.grass;
    g.fillRect(x, y, T, T);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = rnd(c, r, i) > 0.5 ? C.grassDark : C.grassLight;
      const gx = x + rnd(c, r, i + 10) * (T - 4), gy = y + rnd(c, r, i + 20) * (T - 5);
      g.fillRect(gx, gy, 2, 4);
      g.fillRect(gx + 2, gy + 1, 1, 3);
    }
  };

  // first pass: flat ground
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = at(zone, c, r), x = c * T, y = r * T;
      switch (ch) {
        case "g": case "t": case "r":
          grass(x, y, c, r);
          break;
        case "p":
          g.fillStyle = C.path;
          g.fillRect(x, y, T, T);
          for (let i = 0; i < 4; i++) {
            g.fillStyle = C.pathDark;
            g.fillRect(x + rnd(c, r, i) * (T - 3), y + rnd(c, r, i + 5) * (T - 3), 3, 2);
          }
          break;
        case "s":
          g.fillStyle = C.yard;
          g.fillRect(x, y, T, T);
          g.fillStyle = C.yardSeam;
          g.fillRect(x, y, T, 1);
          g.fillRect(x + ((r % 2) * T) / 2, y, 1, T);
          break;
        case "f": case "D":
          g.fillStyle = C.floor;
          g.fillRect(x, y, T, T);
          g.fillStyle = C.floorSeam;
          for (let i = 0; i < 4; i++) g.fillRect(x, y + i * 8, T, 1);
          g.fillRect(x + ((c * 13 + r * 7) % 24) + 3, y, 1, T);
          break;
        case "e":
          g.fillStyle = C.earth;
          g.fillRect(x, y, T, T);
          for (let i = 0; i < 5; i++) {
            g.fillStyle = C.earthDark;
            g.fillRect(x + rnd(c, r, i) * (T - 3), y + rnd(c, r, i + 7) * (T - 2), 3, 2);
          }
          break;
        case "~":
          g.fillStyle = C.water;
          g.fillRect(x, y, T, T);
          break;
        case "c":
          g.fillStyle = C.race;
          g.fillRect(x, y, T, T);
          break;
        case "#":
          g.fillStyle = C.wallTop;
          g.fillRect(x, y, T, T);
          break;
        case "W":
          g.fillStyle = C.lodge;
          g.fillRect(x, y, T, T);
          break;
        default:
          g.fillStyle = C.void;
          g.fillRect(x, y, T, T);
      }
    }
  }

  // second pass: edges and things that stand up
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = at(zone, c, r), x = c * T, y = r * T;
      if (ch === "~" || ch === "c") {
        // a darker lip where the channel meets the bank
        g.fillStyle = ch === "~" ? C.waterDark : C.raceEdge;
        const same = (cc: number, rr: number) => at(zone, cc, rr) === "~" || at(zone, cc, rr) === "c";
        if (!same(c, r - 1)) g.fillRect(x, y, T, 4);
        if (!same(c, r + 1)) g.fillRect(x, y + T - 3, T, 3);
        if (!same(c - 1, r)) g.fillRect(x, y, 3, T);
        if (!same(c + 1, r)) g.fillRect(x + T - 3, y, 3, T);
      }
      if (ch === "#") {
        const below = at(zone, c, r + 1);
        if (below !== "#" && below !== "x") {
          // the face of a wall, seen from the front
          g.fillStyle = C.wallFace;
          g.fillRect(x, y + 10, T, T - 10);
          g.fillStyle = C.wallSeam;
          g.fillRect(x, y + 10, T, 2);
          for (let i = 0; i < 3; i++) g.fillRect(x + 5 + i * 11, y + 12, 1, T - 12);
        }
      }
      if (ch === "W") {
        g.fillStyle = C.lodgeFace;
        g.fillRect(x, y, T, 9);
        g.fillStyle = C.lodgeSeam;
        g.fillRect(x, y + 9, T, 2);
        for (let i = 0; i < 3; i++) g.fillRect(x + ((i * 12 + (c % 2) * 6) % T), y + 14 + i * 6, 12, 1);
      }
    }
  }

  // third pass: trees on top, back to front, so the canopies overlap nicely
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (at(zone, c, r) !== "t") continue;
      const cx = c * T + T / 2 + (rnd(c, r, 1) - 0.5) * 6, cy = r * T + T / 2 + (rnd(c, r, 2) - 0.5) * 4;
      g.fillStyle = "rgba(20,24,18,0.25)";
      g.beginPath();
      g.ellipse(cx, cy + 9, 15, 6, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = C.trunk;
      g.fillRect(cx - 2, cy + 2, 5, 9);
      g.fillStyle = C.tree;
      g.beginPath();
      g.arc(cx, cy - 4, 15 + rnd(c, r, 3) * 3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = C.treeLight;
      g.beginPath();
      g.arc(cx - 4, cy - 8, 7, 0, Math.PI * 2);
      g.fill();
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
