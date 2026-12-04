// The shapes of the parts used in the Mend interaction, drawn with simple geometry.
import type Phaser from "phaser";
import type { MendShape } from "../core/schema";

type G = Phaser.GameObjects.Graphics;

function turn(x: number, y: number, rot: number): [number, number] {
  switch (((rot % 4) + 4) % 4) {
    case 1: return [-y, x];
    case 2: return [-x, -y];
    case 3: return [y, -x];
    default: return [x, y];
  }
}

function poly(g: G, cx: number, cy: number, s: number, rot: number, pts: number[][], fill: boolean): void {
  g.beginPath();
  pts.forEach(([px, py], i) => {
    const [x, y] = turn(px!, py!, rot);
    if (i === 0) g.moveTo(cx + x * s, cy + y * s);
    else g.lineTo(cx + x * s, cy + y * s);
  });
  g.closePath();
  if (fill) g.fillPath();
  else g.strokePath();
}

const rect = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

const POLYS: Record<MendShape, number[][][]> = {
  cog: [Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2 + Math.PI / 16, rad = i % 2 === 0 ? 0.98 : 0.7;
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  })],
  ring: [],
  pane: [rect(-0.8, -0.8, 0.8, 0.8)],
  pin: [rect(-0.17, -0.95, 0.17, 0.95), rect(-0.36, -0.16, 0.36, 0.16)],
  spring: [rect(-0.8, -0.92, 0.8, -0.52), rect(-0.2, -0.52, 0.2, 0.52), rect(-0.8, 0.52, 0.8, 0.92)],
  shutter: [[[-0.92, 0.78], [0.92, 0.78], [0.46, -0.78], [-0.46, -0.78]]],
  wick: [rect(-0.82, -0.92, 0.82, -0.42), rect(-0.22, -0.42, 0.22, 0.92)],
  lens: [rect(-0.22, -1.12, 0.22, -0.7)],
  arm: [rect(-0.82, -0.92, -0.32, 0.92), rect(-0.32, 0.42, 0.82, 0.92)],
};

/**
 * Draw a part. Set the fill or line style on the graphics first.
 * hole is the colour to punch through for rings and cog centres.
 */
export function drawShape(g: G, shape: MendShape, cx: number, cy: number, s: number, rot: number, fill: boolean, hole: number): void {
  for (const p of POLYS[shape]) poly(g, cx, cy, s, rot, p, fill);
  if (shape === "ring" || shape === "lens") {
    if (fill) {
      g.fillCircle(cx, cy, s * 0.88);
      g.fillStyle(hole, 1);
      g.fillCircle(cx, cy, s * (shape === "ring" ? 0.52 : 0.6));
    } else {
      g.strokeCircle(cx, cy, s * 0.88);
      if (shape === "ring") g.strokeCircle(cx, cy, s * 0.52);
    }
  }
  if (shape === "cog" && fill) {
    g.fillStyle(hole, 1);
    g.fillCircle(cx, cy, s * 0.26);
  }
  if (shape === "pane" && fill) {
    g.fillStyle(hole, 0.35);
    g.fillRect(cx - s * 0.62, cy - s * 0.62, s * 1.24, s * 1.24);
  }
}

/**
 * Draw a part turned by any angle and squashed, for parts that move (Echo Mend).
 * rot is the part's quarter turns in its place; angle is radians on top of that; sy squashes it along its own length.
 */
export function drawShapeAt(g: G, shape: MendShape, cx: number, cy: number, s: number, rot: number, angle: number, sy: number, fill: boolean, hole: number): void {
  const a = (rot * Math.PI) / 2 + angle, ca = Math.cos(a), sa = Math.sin(a);
  for (const pts of POLYS[shape]) {
    g.beginPath();
    pts.forEach(([px, py], i) => {
      const x = px!, y = py! * sy;
      const X = cx + (x * ca - y * sa) * s, Y = cy + (x * sa + y * ca) * s;
      if (i === 0) g.moveTo(X, Y);
      else g.lineTo(X, Y);
    });
    g.closePath();
    if (fill) g.fillPath();
    else g.strokePath();
  }
  if (shape === "ring" || shape === "lens") {
    if (fill) {
      g.fillCircle(cx, cy, s * 0.88);
      g.fillStyle(hole, 1);
      g.fillCircle(cx, cy, s * (shape === "ring" ? 0.52 : 0.6));
    } else {
      g.strokeCircle(cx, cy, s * 0.88);
      if (shape === "ring") g.strokeCircle(cx, cy, s * 0.52);
    }
  }
  if (shape === "cog" && fill) {
    g.fillStyle(hole, 1);
    g.fillCircle(cx, cy, s * 0.26);
  }
}
