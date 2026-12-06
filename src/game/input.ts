// Input is defined as actions, not keys. Keyboard, gamepad and touch all feed the same small set of buttons,
// so nothing else in the game needs to know which device the player is holding.
export type Btn = "use" | "look" | "cancel" | "bag" | "arts" | "tracker" | "menu" | "rotate" | "left" | "right" | "up" | "down";
export type Device = "keys" | "touch" | "pad";

const KEYMAP: Record<string, Btn[]> = {
  KeyE: ["use"], Space: ["use"], Enter: ["use"],
  KeyQ: ["look"],
  Escape: ["cancel"], Backspace: ["cancel"],
  KeyB: ["bag"], KeyI: ["bag"],
  KeyK: ["arts"],
  KeyJ: ["tracker"],
  KeyM: ["menu"],
  KeyR: ["rotate"],
  ArrowLeft: ["left"], KeyA: ["left"],
  ArrowRight: ["right"], KeyD: ["right"],
  ArrowUp: ["up"], KeyW: ["up"],
  ArrowDown: ["down"], KeyS: ["down"],
};

// Some keyboards, remapping tools and embedded browsers do not report which physical key was pressed.
// When that happens, go by the character instead, so Space is always Space.
const KEY_FALLBACK: Record<string, string> = {
  " ": "Space", spacebar: "Space", enter: "Enter", e: "KeyE", q: "KeyQ", escape: "Escape", esc: "Escape", backspace: "Backspace",
  b: "KeyB", i: "KeyI", k: "KeyK", j: "KeyJ", m: "KeyM", r: "KeyR",
  arrowleft: "ArrowLeft", arrowright: "ArrowRight", arrowup: "ArrowUp", arrowdown: "ArrowDown",
  left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", a: "KeyA", d: "KeyD", w: "KeyW", s: "KeyS",
};
/** The key as the game knows it: by position when the browser says, by character when it does not. */
function codeOf(e: KeyboardEvent): string {
  if (KEYMAP[e.code]) return e.code;
  return KEY_FALLBACK[(e.key ?? "").toLowerCase()] ?? e.code;
}

// Standard gamepad layout: A, B, X, Y, LB, RB, then Start at 9 and the pad at 12 to 15.
const PADMAP: Record<number, Btn> = { 0: "use", 1: "cancel", 2: "look", 3: "bag", 4: "arts", 5: "tracker", 9: "menu", 12: "up", 13: "down", 14: "left", 15: "right" };

export class Input {
  device: Device = "keys";
  fine = false; // Shift, for small careful steps
  onPress: (btn: Btn) => void = () => {};
  onDevice: (d: Device) => void = () => {};
  onFirstGesture: () => void = () => {};

  private down = new Set<string>();
  private stick = { x: 0, y: 0 };
  private touchHeld = new Set<Btn>();
  private padHeld = new Set<number>();
  private padAxis = { x: 0, y: 0 };
  private gestured = false;

  constructor() {
    window.addEventListener("keydown", (e) => {
      if (this.typing(e)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts such as Ctrl R belong to the browser
      const code = codeOf(e);
      const btns = KEYMAP[code];
      this.fine = e.shiftKey;
      if (!btns) return;
      e.preventDefault();
      this.gesture();
      this.setDevice("keys");
      if (e.repeat) {
        // let held arrows repeat in menus, nothing else
        for (const b of btns) if (b === "up" || b === "down" || b === "left" || b === "right") this.onPress(b);
        return;
      }
      this.down.add(code);
      for (const b of btns) this.onPress(b);
    });
    window.addEventListener("keyup", (e) => {
      this.fine = e.shiftKey;
      const code = codeOf(e);
      this.down.delete(code);
      this.down.delete(e.code);
      if (KEYMAP[code] && !this.typing(e)) e.preventDefault();
    });
    // A clicked button keeps the browser's focus, and Space or Enter would then press it a second time
    // while the game also acts on the key. Hand focus straight back so each key does one thing.
    window.addEventListener("click", (e) => {
      const el = (e.target as HTMLElement | null)?.closest?.("button, input[type=checkbox], label");
      if (el) (document.activeElement as HTMLElement | null)?.blur?.();
    }, true);
    window.addEventListener("pointerup", () => {
      const el = document.activeElement as HTMLInputElement | null;
      if (el?.tagName === "INPUT" && el.type === "range") setTimeout(() => el.blur(), 0);
    }, true);
    window.addEventListener("blur", () => {
      this.down.clear();
      this.touchHeld.clear();
      this.stick = { x: 0, y: 0 };
    });
    window.addEventListener("pointerdown", (e) => {
      this.gesture();
      if (e.pointerType === "touch") this.setDevice("touch");
    }, true);
  }

  /** True when the key belongs to a text box or a slider and the game should leave it alone. */
  private typing(e: KeyboardEvent): boolean {
    const el = e.target as HTMLInputElement | null;
    if (!el || (el.tagName !== "TEXTAREA" && el.tagName !== "INPUT")) return false;
    if (e.code === "Escape") {
      if (e.type === "keydown") el.blur(); // Escape always leaves the box and goes on to close the menu
      return false;
    }
    if (el.tagName === "INPUT" && el.type !== "text") return e.code.startsWith("Arrow"); // arrows move a slider
    return true;
  }

  private gesture(): void {
    if (this.gestured) return;
    this.gestured = true;
    this.onFirstGesture();
  }

  private setDevice(d: Device): void {
    if (this.device === d) return;
    this.device = d;
    this.onDevice(d);
  }

  /** Tap to walk: the world listens here for a finger on the open screen (screen coordinates). */
  onTap: ((x: number, y: number, phase: "down" | "move" | "up" | "cancel") => void) | null = null;
  tap(x: number, y: number, phase: "down" | "move" | "up" | "cancel"): void {
    if (phase === "down") this.noteTouch();
    this.onTap?.(x, y, phase);
  }

  /** Called by the touch controls. */
  setStick(x: number, y: number): void {
    this.stick = { x, y };
  }
  /** A finger went down on the touch controls. Counts as a gesture without pressing any button. */
  noteTouch(): void {
    this.gesture();
    this.setDevice("touch");
  }
  touchPress(btn: Btn): void {
    this.gesture();
    this.setDevice("touch");
    this.onPress(btn);
  }
  touchHold(btn: Btn, held: boolean): void {
    if (held) this.touchHeld.add(btn);
    else this.touchHeld.delete(btn);
  }

  held(btn: Btn): boolean {
    if (this.touchHeld.has(btn)) return true;
    for (const code of this.down) if (KEYMAP[code]?.includes(btn)) return true;
    for (const [i, b] of Object.entries(PADMAP)) if (b === btn && this.padHeld.has(Number(i))) return true;
    if (btn === "left") return this.padAxis.x < -0.5;
    if (btn === "right") return this.padAxis.x > 0.5;
    return false;
  }

  /** Movement as a vector no longer than 1. */
  axis(): { x: number; y: number } {
    let x = 0, y = 0;
    if (this.held("left")) x -= 1;
    if (this.held("right")) x += 1;
    if (this.held("up")) y -= 1;
    if (this.held("down")) y += 1;
    x += this.stick.x + this.padAxis.x;
    y += this.stick.y + this.padAxis.y;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  /** Read the gamepad. Call once a frame. */
  poll(): void {
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    const pad = [...pads].find((p) => p && p.connected);
    if (!pad) {
      this.padHeld.clear();
      this.padAxis = { x: 0, y: 0 };
      return;
    }
    pad.buttons.forEach((b, i) => {
      const was = this.padHeld.has(i);
      if (b.pressed && !was) {
        this.padHeld.add(i);
        this.gesture();
        this.setDevice("pad");
        const btn = PADMAP[i];
        if (btn) this.onPress(btn);
      } else if (!b.pressed && was) this.padHeld.delete(i);
    });
    const dead = (v: number) => (Math.abs(v) < 0.22 ? 0 : v);
    this.padAxis = { x: dead(pad.axes[0] ?? 0), y: dead(pad.axes[1] ?? 0) };
    if (this.padAxis.x || this.padAxis.y) this.setDevice("pad");
  }
}
