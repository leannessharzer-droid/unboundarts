// Playtest mode (D75): only for Leanne, only on its own link (?playtest).
// The game pauses at the moment a question matters and asks it right there, with answers to tap and room for a note.
// A "Note to Claude" button is there the whole time. Each answer and note is sent to /api/playtest with where the
// player was and what had just happened, so Claude can read them next time instead of Leanne copying them into chat.
// Nothing here runs for anyone else, and nothing here changes the game itself.
import type { Session } from "./session";
import { BUILD } from "../content";
import checks from "../content/playtests.json";

export interface Trigger {
  /** Fires when this entry is written to the play log (e for the kind, d for the detail if given). */
  log?: { e: string; d?: string };
  /** Fires when this flag is set. */
  flag?: string;
  /** Fires this many minutes into the session. */
  afterMin?: number;
}
export interface Question {
  id: string;
  when: Trigger;
  text: string;
  choices: string[];
  /** Shown small under the question: what each answer decides (D21). */
  decides?: string;
}
export interface Check {
  id: string;
  title: string;
  questions: Question[];
}

interface SpeechRec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

const ENDPOINT = "/api/playtest";
const QUEUE_KEY = "unboundarts.playtest.queue";
const DONE_KEY = "unboundarts.playtest.done";

const read = <T>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "") as T;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* a private window: answers still send, they just are not remembered */
  }
};

/** The check to run: ?playtest=fc7 picks one; a bare ?playtest runs the newest. */
export function pickCheck(param: string | null): Check | null {
  if (param === null) return null;
  const all = checks as Check[];
  return all.find((c) => c.id === param) ?? all[all.length - 1] ?? null;
}

/** The context Claude needs to make sense of an answer: where, when, what just happened. */
function context(session: Session) {
  const s = session.state;
  return {
    build: BUILD,
    zone: s.zone,
    tile: [Math.round((s.x / 32) * 10) / 10, Math.round((s.y / 32) * 10) / 10],
    minutes: Math.round(s.playMs / 6000) / 10,
    lastEvents: s.log.slice(-12).map((l) => `${l.t}s ${l.e}${l.d ? " " + l.d : ""}`),
    skills: Object.fromEntries(s.skills),
    device: matchMedia("(pointer: coarse)").matches ? (innerHeight > innerWidth ? "phone upright" : "phone sideways") : "laptop",
  };
}

/** A picture of the game as it is now, small enough to send: a JPEG at most 960 wide. */
function snapshot(): Promise<string | null> {
  return new Promise((resolve) => {
    const game = (window as unknown as { __toy?: { world?: { game?: { renderer?: { snapshot(cb: (img: HTMLImageElement | unknown) => void): void } } } } }).__toy?.world?.game;
    if (!game?.renderer) return resolve(null);
    const timer = setTimeout(() => resolve(null), 1500);
    game.renderer.snapshot((img) => {
      clearTimeout(timer);
      if (!(img instanceof HTMLImageElement)) return resolve(null);
      const draw = () => {
        const k = Math.min(1, 960 / img.width), c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.72));
      };
      if (img.complete) draw();
      else img.onload = draw;
    });
  });
}

async function send(entry: object): Promise<boolean> {
  const queue = [...read<object[]>(QUEUE_KEY, []), entry];
  const left: object[] = [];
  for (const e of queue) {
    try {
      const r = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(e) });
      if (!r.ok) left.push(e);
    } catch {
      left.push(e);
    }
  }
  // a picture is too big to keep on the phone for later: an unsent one keeps its words and drops the picture
  write(QUEUE_KEY, left.map((e) => ({ ...e, image: undefined })));
  return left.length === 0;
}

// ------------------------------------------------------------------ the card
const css = `
.pt-veil{position:fixed;inset:0;background:rgba(10,8,6,.62);display:flex;align-items:center;justify-content:center;z-index:50;padding:16px}
.pt-card{background:#f4ecd8;color:#2b2118;border:3px solid #e7a93e;border-radius:12px;max-width:460px;width:100%;padding:18px 18px 14px;font:16px/1.4 Georgia,serif;box-shadow:0 10px 40px rgba(0,0,0,.5)}
.pt-tag{font:600 12px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#9a6a1c;margin-bottom:8px}
.pt-q{font-size:19px;margin:0 0 12px}
.pt-choices{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}
.pt-choices button,.pt-send,.pt-skip{font:600 16px/1.2 system-ui,sans-serif;border-radius:9px;padding:12px 14px;border:2px solid #c9b48a;background:#fffaf0;color:#2b2118;text-align:left;cursor:pointer}
.pt-choices button.on{border-color:#5d7a3a;background:#e3eed2}
.pt-decides{font:13px/1.35 system-ui,sans-serif;color:#6b5a44;margin:0 0 10px}
.pt-card textarea{width:100%;box-sizing:border-box;min-height:70px;border-radius:8px;border:2px solid #c9b48a;padding:8px;font:15px/1.35 system-ui,sans-serif;background:#fffdf6;color:#2b2118}
.pt-card textarea::placeholder{color:#9a8b74}
.pt-row{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}
.pt-send{background:#5d7a3a;color:#fff;border-color:#5d7a3a;text-align:center}
.pt-send:disabled{opacity:.45}
.pt-skip{background:transparent;text-align:center}
.pt-note-btn{position:fixed;left:max(10px,env(safe-area-inset-left));top:calc(max(10px,env(safe-area-inset-top)) + 52px);z-index:40;font:600 13px/1 system-ui,sans-serif;padding:9px 11px;border-radius:20px;border:2px solid #e7a93e;background:rgba(36,28,20,.85);color:#f4ecd8;cursor:pointer}
.pt-shot{margin:0 0 10px;display:flex;flex-direction:column;gap:6px}
.pt-shot img{width:100%;border-radius:8px;border:2px solid #c9b48a}
.pt-shot .pt-skip{align-self:flex-start;padding:6px 10px;font-size:13px}
.pt-mic{margin-top:8px;font:600 15px/1 system-ui,sans-serif;padding:10px 12px;border-radius:9px;border:2px solid #c9b48a;background:#fffaf0;color:#2b2118;cursor:pointer}
.pt-mic.on{background:#d8432c;color:#fff;border-color:#d8432c}
.pt-card{max-height:calc(100vh - 32px);overflow:auto}
.pt-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:60;background:#2b2118;color:#f4ecd8;padding:9px 14px;border-radius:18px;font:14px system-ui,sans-serif}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function toast(msg: string): void {
  const t = el("div", "pt-toast", msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2400);
}

/** Show a card and wait for the player. Returns the answer, or null for "not now". Keys never reach the game while it is open. */
function card(opts: { tag: string; text: string; choices: string[]; decides?: string; notePlaceholder: string; sendLabel: string; image?: string }): Promise<{ choice: string | null; note: string; image: string | null } | null> {
  return new Promise((resolve) => {
    const veil = el("div", "pt-veil"), box = el("div", "pt-card");
    box.append(el("div", "pt-tag", opts.tag), el("p", "pt-q", opts.text));
    let choice: string | null = null;
    let image: string | null = opts.image ?? null;
    let stopMic = () => {};
    const send = el("button", "pt-send", opts.sendLabel) as HTMLButtonElement;
    // a typed (or spoken) answer is always enough: no choice has to fit
    const ready = () => (send.disabled = !choice && !note.value.trim());
    if (image) {
      const shot = el("div", "pt-shot"), img = el("img"), drop = el("button", "pt-skip", "Remove picture");
      img.src = image;
      drop.onclick = () => {
        image = null;
        shot.remove();
      };
      shot.append(img, drop);
      box.append(shot);
    }
    if (opts.choices.length) {
      const list = el("div", "pt-choices");
      for (const c of opts.choices) {
        const b = el("button", "", c);
        b.onclick = () => {
          choice = c;
          for (const x of list.children) x.classList.toggle("on", x === b);
          ready();
        };
        list.append(b);
      }
      box.append(list);
      send.disabled = true;
    }
    if (opts.decides) box.append(el("p", "pt-decides", opts.decides));
    const note = el("textarea");
    note.placeholder = opts.notePlaceholder;
    note.oninput = ready;
    box.append(note);
    // speak instead of typing, where the browser can turn speech into words
    const Rec = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
    let rec: SpeechRec | null = null;
    if (Rec) {
      const mic = el("button", "pt-mic", "🎤 Speak");
      const stopRec = () => {
        rec?.stop();
        rec = null;
        mic.textContent = "🎤 Speak";
        mic.classList.remove("on");
      };
      mic.onclick = () => {
        if (rec) return stopRec();
        rec = new Rec();
        rec.lang = "en-CA";
        rec.interimResults = true;
        rec.continuous = true;
        const base = note.value ? note.value.replace(/\s*$/, " ") : "";
        rec.onresult = (e) => {
          let said = "";
          for (let i = 0; i < e.results.length; i++) said += e.results[i]![0]!.transcript;
          note.value = base + said;
          ready();
        };
        rec.onend = () => stopRec();
        rec.onerror = () => stopRec();
        rec.start();
        mic.textContent = "■ Stop listening";
        mic.classList.add("on");
      };
      box.append(mic);
      stopMic = stopRec;
    }
    const skip = el("button", "pt-skip", "Not now");
    const row = el("div", "pt-row");
    row.append(skip, send);
    box.append(row);
    veil.append(box);
    const stop = (e: Event) => e.stopPropagation();
    veil.addEventListener("keydown", stop, true);
    veil.addEventListener("keyup", stop, true);
    const close = (v: { choice: string | null; note: string; image: string | null } | null) => {
      stopMic();
      window.removeEventListener("keydown", swallow, true);
      veil.remove();
      resolve(v);
    };
    // while the card is open the game hears no keys, so typing a note never walks the player off
    const swallow = (e: KeyboardEvent) => {
      if (!veil.contains(e.target as Node)) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", swallow, true);
    send.onclick = () => close({ choice, note: note.value.trim(), image });
    skip.onclick = () => close(null);
    document.body.append(veil);
    ready();
    // no answer is picked for you: a Space meant for the game must not choose one
    if (!opts.choices.length) note.focus();
  });
}

// ------------------------------------------------------------------ the mode
export function startPlaytest(session: Session, check: Check | null): void {
  const style = el("style");
  style.textContent = css;
  document.head.append(style);
  const done = new Set(read<string[]>(DONE_KEY, []));
  let open = false;

  const ask = async (q: Question) => {
    open = true;
    await session.pauseFor(async () => {
      const got = await card({
        tag: `Playtest · ${check!.title}`, text: q.text, choices: q.choices, decides: q.decides,
        notePlaceholder: "None of these fit? Type or speak your own answer here. Or add to the one you picked.", sendLabel: "Send",
      });
      done.add(`${check!.id}.${q.id}`);
      write(DONE_KEY, [...done]);
      if (!got) return;
      const ok = await send({ kind: "answer", check: check!.id, question: q.id, text: q.text, answer: got.choice ?? "(own answer)", note: got.note, ctx: context(session) });
      toast(ok ? "Sent to Claude ✓" : "Saved here. It will send when you are online.");
    });
    open = false;
  };

  // the note button: say anything, any time
  const btn = el("button", "pt-note-btn", "📸 Snap + tell Claude");
  btn.onclick = async () => {
    if (open) return;
    open = true;
    // the picture is taken first, so it shows the moment as it was, not the card
    const image = await snapshot();
    await session.pauseFor(async () => {
      const got = await card({
        tag: "Snap + tell Claude", text: "What do you like or not like right now?", choices: [], image: image ?? undefined,
        notePlaceholder: "Type or speak: confusing, fun, ugly, broken, an idea... I will see the picture and where you were.", sendLabel: "Send",
      });
      if (!got?.note && !got?.image) return;
      const ok = await send({ kind: "note", check: check?.id ?? null, note: got.note, image: got.image, ctx: context(session) });
      toast(ok ? "Sent to Claude ✓" : "Saved here. It will send when you are online.");
    });
    open = false;
  };
  document.body.append(btn);

  // try anything left from last time
  if (read<object[]>(QUEUE_KEY, []).length) void send({ kind: "note", check: null, note: "(resend)", ctx: { build: BUILD } }).then(() => undefined);

  if (!check) return;
  let lastLog: unknown = session.state.log[session.state.log.length - 1];
  const fired = new Set<string>();
  setInterval(() => {
    const s = session.state;
    if (!session.started) return;
    // what was written to the log since the last look
    const fresh: { e: string; d?: string }[] = [];
    for (let i = s.log.length - 1; i >= 0 && s.log[i] !== lastLog; i--) fresh.unshift(s.log[i]!);
    lastLog = s.log[s.log.length - 1];
    for (const q of check.questions) {
      const id = `${check.id}.${q.id}`;
      if (done.has(id)) continue;
      const w = q.when;
      const hit =
        (w.log && fresh.some((l) => l.e === w.log!.e && (w.log!.d === undefined || l.d === w.log!.d))) ||
        (w.flag !== undefined && s.flags.has(w.flag)) ||
        (w.afterMin !== undefined && s.playMs >= w.afterMin * 60000);
      if (hit) fired.add(id);
    }
    // ask one at a time, only when the game is not already busy with words or a card
    if (open || session.busy) return;
    const next = check.questions.find((q) => fired.has(`${check.id}.${q.id}`) && !done.has(`${check.id}.${q.id}`));
    if (next) void ask(next);
  }, 400);
}
