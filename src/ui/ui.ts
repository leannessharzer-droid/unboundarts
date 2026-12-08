// Every menu, card, prompt and message on screen. Plain HTML laid over the game, so text stays sharp
// and the same buttons work with a mouse, a finger, a keyboard or a gamepad.
import type { Btn, Input } from "../game/input";
import type { Sound } from "../game/audio";

/** The playtest questions on the end card, as string keys. Playtest 3 asks whether everything works. */
const END_QUESTIONS: { id: string; answers: string[] }[] = [
  { id: "q1", answers: ["yes", "stutter", "no"] },
  { id: "q2", answers: ["yes", "mostly", "no"] },
  { id: "q3", answers: ["never", "once", "more"] },
  { id: "q4", answers: ["yes", "mostly", "no"] },
  { id: "q5", answers: ["yes", "mostly", "no"] },
  { id: "q6", answers: ["never", "once", "more"] },
];

type Child = HTMLElement | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | ((e: Event) => void)> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, ""), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const kid of kids) if (kid) el.append(kid);
  return el;
}

/** Replace everything inside an element, skipping anything empty. */
function fill(el: HTMLElement, ...kids: Child[]): void {
  el.replaceChildren(...kids.filter((k): k is HTMLElement | string => !!k));
}

export interface BagEntry {
  id: string;
  name: string;
  desc: string;
  uses: { label: string; run: () => void }[];
}
export interface ArtEntry {
  name: string;
  blurb: string;
  level: number;
  progress: number; // 0 to 1 through this level
  sense?: { name: string; desc: string; colour: string };
  nodes: { name: string; desc: string; kind: "action" | "perk" | "knowledge"; status: "learned" | "open" | "shape"; ways: { text: string; done: boolean }[] }[];
}
export interface TrackerData {
  places: { name: string; count: number }[];
  found: { name: string; size: string }[];
  total: number;
}
export interface UnlockData {
  title: string;
  sense?: string;
  colour: string;
  now: string;
  where: string;
  next: string;
  places?: string;
  picture?: { url: string; w: number; h: number }; // the first frame of a sprite sheet, shown large
}
export interface AskData {
  speaker?: string;
  portrait?: string;
  text: string;
  options: string[];
}
export interface EndData {
  minutes: number;
  found: number;
  total: number;
  copy: (answers: Record<string, string>) => string;
}

export interface FightButton {
  id: string;
  icon: string;
  label: string;
  ready: boolean;
  count?: number;
  cool?: number; // 0 to 1: how much of the wait is left
  cost?: number; // mana it takes (D78)
  glow?: boolean; // the move that matters right now
  hint?: string;
  small?: boolean; // a narrow helper button, such as Swap
}

const WALK_KEYS = { both: "ui.walk.both", pad: "ui.walk.pad", tap: "ui.walk.tap", stick: "ui.walk.stick" } as const;

export interface UiModel {
  t(key: string, vars?: Record<string, string | number>): string;
  bag(): BagEntry[];
  arts(): ArtEntry[];
  tracker(): TrackerData;
  hint(level: 0 | 1 | 2): string | undefined;
  settings(): { volume: number; assist: boolean; walk: "both" | "tap" | "stick" | "pad" };
  setVolume(v: number): void;
  setWalk(w: "both" | "tap" | "stick" | "pad"): void;
  setAssist(on: boolean): void;
  exportSave(): string;
  importSave(text: string): string | null; // returns an error message or null
  reset(): void;
  playLog(): string;
  build: string;
}

type PanelKind = "bag" | "arts" | "tracker" | "menu";

export class UI {
  private root: HTMLElement;
  private lead: HTMLElement;
  private tabs: Record<PanelKind, HTMLButtonElement>;
  private toasts: HTMLElement;
  /** One line during a fight saying what just happened, replaced at once by the next (D76). */
  private fightLineEl = h("div", { class: "fightline", hidden: true });
  /** A button for each fight move, shown only in a fight (D77). Keys 1 to 4 press them too. */
  private fightBarEl = h("div", { class: "fightbar", hidden: true });
  private fightBarSig = "";
  private fightManaFill = h("div", { class: "fmana-fill" });
  private fightManaText = h("span", { class: "fmana-text" });
  private fightManaEl = h("div", { class: "fmana", hidden: true }, this.fightManaFill, this.fightManaText);
  private fightPick: ((id: string) => void) | null = null;
  private fightIds: string[] = [];
  private fightLineTimer = 0;
  private prompt: HTMLElement;
  private sayBox: HTMLElement;
  private sayCatch!: HTMLElement;
  private backdropCloses = false;
  private layer: HTMLElement; // holds whichever modal is open
  private chrome: HTMLElement;
  private chromeStatus!: HTMLElement;
  private touch: HTMLElement;
  private useBtn!: HTMLButtonElement;
  private lookBtn!: HTMLButtonElement;

  private navItems: HTMLElement[] = [];
  private navIndex = 0;
  private onCancel: (() => void) | null = null;
  private sayAdvance: (() => void) | null = null;
  private panel: PanelKind | null = null;
  private toastQueue: { text: string; kind: string }[] = [];
  private toastBusy = false;
  private modalCount = 0;

  constructor(private model: UiModel, private input: Input, private sound: Sound) {
    const t = model.t;
    this.root = document.getElementById("ui")!;
    this.lead = h("div", { class: "lead", hidden: true });
    const tab = (kind: PanelKind, key: string, label: string) =>
      h("button", { class: "tab", hidden: kind !== "menu", "data-tab": kind, click: () => this.togglePanel(kind) }, h("span", { class: "tab-label" }, label), h("kbd", {}, key)) as HTMLButtonElement;
    this.tabs = {
      bag: tab("bag", "B", t("ui.bag")),
      arts: tab("arts", "K", t("ui.arts")),
      tracker: tab("tracker", "J", t("ui.discoveries")),
      menu: tab("menu", "Esc", t("ui.menu")),
    };
    this.toasts = h("div", { class: "toasts" });
    this.prompt = h("div", { class: "prompt", hidden: true });
    this.sayBox = h("div", { class: "say", hidden: true, click: () => this.sayAdvance?.() });
    // While words are up, a click or a tap anywhere on the screen moves them on, not only on the box.
    this.sayCatch = h("div", { class: "say-catch", hidden: true, click: () => this.sayAdvance?.() });
    this.layer = h("div", { class: "layer", hidden: true, click: (e) => { if (e.target === this.layer && this.backdropCloses) this.onCancel?.(); } });
    this.chrome = h("div", { class: "chrome", hidden: true });
    this.touch = this.buildTouch();
    this.root.append(
      // the walking layer goes first so everything else on screen sits above it and takes its own taps
      this.touch,
      h("div", { class: "top" }, this.lead, h("div", { class: "tabs" }, this.tabs.bag, this.tabs.arts, this.tabs.tracker, this.tabs.menu)),
      this.toasts, this.fightLineEl, this.fightManaEl, this.fightBarEl, this.prompt, this.chrome, this.sayCatch, this.sayBox, this.layer,
    );
  }

  // ------------------------------------------------------------------ state
  /** True while something on screen wants the player's full attention. The world waits. */
  get modal(): boolean {
    return this.modalCount > 0 || this.sayAdvance !== null;
  }

  setDevice(device: "keys" | "touch" | "pad"): void {
    this.root.dataset.device = device;
  }

  // ------------------------------------------------------------------ buttons from any device
  handle(btn: Btn): boolean {
    if (this.sayAdvance) {
      if (btn === "use" || btn === "cancel") this.sayAdvance();
      return true;
    }
    if (this.modalCount > 0) {
      if (btn === "cancel" || (this.panel && btn === this.panel)) {
        if (this.onCancel) this.onCancel();
      } else if (btn === "down" || btn === "right") this.moveNav(1, btn);
      else if (btn === "up" || btn === "left") this.moveNav(-1, btn);
      else if (btn === "use") this.navItems[this.navIndex]?.click();
      else if (this.panel && (btn === "bag" || btn === "arts" || btn === "tracker" || btn === "menu")) this.togglePanel(btn);
      return true;
    }
    if (btn === "bag" || btn === "arts" || btn === "tracker") {
      if (!this.tabs[btn].hidden) this.togglePanel(btn);
      return true;
    }
    if (btn === "menu" || btn === "cancel") {
      this.togglePanel("menu");
      return true;
    }
    return false;
  }

  private moveNav(by: number, btn: Btn): void {
    const cur = this.navItems[this.navIndex];
    if (cur instanceof HTMLInputElement && cur.type === "range" && (btn === "left" || btn === "right")) {
      cur.value = String(Math.min(100, Math.max(0, Number(cur.value) + by * 10)));
      cur.dispatchEvent(new Event("input"));
      return;
    }
    if (!this.navItems.length) return;
    if (this.navIndex < 0) this.navIndex = by > 0 ? -1 : 0; // the first move lands on the first or the last item
    this.navIndex = (this.navIndex + by + this.navItems.length) % this.navItems.length;
    this.showNav();
    this.sound.play("tick");
  }

  private showNav(): void {
    this.navItems.forEach((el, i) => el.classList.toggle("nav", i === this.navIndex));
    this.navItems[this.navIndex]?.scrollIntoView({ block: "nearest" });
  }

  /** backdropCloses: a click on the dimmed area around the card closes it. For menus, not for cards that must be read. */
  private openLayer(content: HTMLElement, onCancel: (() => void) | null, wide = false, backdropCloses = false, quietCursor = false): void {
    this.backdropCloses = backdropCloses;
    this.layer.replaceChildren(content);
    this.layer.hidden = false;
    this.layer.classList.toggle("wide", wide);
    this.modalCount = 1;
    this.onCancel = onCancel;
    this.navItems = [...content.querySelectorAll<HTMLElement>("[data-nav]")];
    // quietCursor: no button is outlined until a key or stick moves the cursor. Used where an outline could be
    // mistaken for an answer already picked.
    this.navIndex = quietCursor ? -1 : Math.max(0, this.navItems.findIndex((el) => el.hasAttribute("data-first")));
    this.showNav();
    this.prompt.hidden = true;
  }

  private closeLayer(): void {
    this.layer.hidden = true;
    this.layer.replaceChildren();
    this.modalCount = 0;
    this.onCancel = null;
    this.navItems = [];
    this.panel = null;
    for (const b of Object.values(this.tabs)) b.classList.remove("on");
  }

  // ------------------------------------------------------------------ heads up display
  setLead(text: string | null): void {
    if (!text) {
      this.lead.hidden = true;
      return;
    }
    const changed = this.lead.dataset.text !== text;
    this.lead.dataset.text = text;
    this.lead.replaceChildren(h("span", { class: "lead-tag" }, this.model.t("ui.lead")), text);
    this.lead.hidden = false;
    if (changed) {
      this.lead.classList.remove("flash");
      void this.lead.offsetWidth;
      this.lead.classList.add("flash");
    }
  }

  /** Tabs appear only once the player has something to put in them. */
  showTabs(show: { bag: boolean; arts: boolean; tracker: boolean }): void {
    for (const kind of ["bag", "arts", "tracker"] as const) {
      const btn = this.tabs[kind];
      if (btn.hidden && show[kind]) {
        btn.hidden = false;
        btn.classList.add("fresh");
        setTimeout(() => btn.classList.remove("fresh"), 2400);
      }
    }
  }

  setPrompt(primary: { verb: string; target: string } | null, canLook: boolean): void {
    if (this.modal || !primary) {
      this.prompt.hidden = true;
      this.useBtn.textContent = "";
      this.useBtn.classList.remove("ready");
      this.lookBtn.hidden = true;
      return;
    }
    const sig = `${primary.verb}|${primary.target}|${canLook}`;
    if (this.prompt.dataset.sig !== sig) {
      this.prompt.dataset.sig = sig;
      fill(this.prompt,
        h("span", { class: "key" }, this.model.t("ui.prompt.use")), h("b", {}, primary.verb), h("span", { class: "target" }, primary.target),
        canLook ? h("span", { class: "sep" }) : null,
        canLook ? h("span", { class: "key" }, this.model.t("ui.prompt.look")) : null,
        canLook ? h("span", {}, this.model.t("verb.look")) : null,
      );
      this.useBtn.textContent = primary.verb;
    }
    this.useBtn.classList.add("ready");
    this.lookBtn.hidden = !canLook;
    this.prompt.hidden = false;
  }

  /** Show the fight moves, or hide the bar with null. Rebuilt only when something about the buttons changes. */
  fightBar(buttons: FightButton[] | null, pick?: (id: string) => void, mana?: { cur: number; max: number; label: string }): void {
    this.fightManaEl.hidden = !mana || !buttons?.length;
    if (mana && buttons?.length) {
      this.fightManaFill.style.width = `${(100 * mana.cur) / mana.max}%`;
      const txt = `${mana.label} ${mana.cur} / ${mana.max}`;
      if (this.fightManaText.textContent !== txt) this.fightManaText.textContent = txt;
    }
    if (!buttons || !buttons.length) {
      if (!this.fightBarEl.hidden) this.fightBarEl.hidden = true;
      this.fightBarSig = "";
      this.fightIds = [];
      return;
    }
    this.fightPick = pick ?? null;
    const sig = JSON.stringify(buttons.map((b) => [b.id, b.ready, b.count, b.glow, b.label, b.cool ? Math.round(b.cool * 20) : 0]));
    this.fightBarEl.hidden = false;
    if (sig === this.fightBarSig) return;
    this.fightBarSig = sig;
    this.fightIds = buttons.map((b) => b.id);
    this.fightBarEl.replaceChildren(
      ...buttons.map((b, i) => {
        const btn = h("button", {
          class: "fbtn" + (b.ready ? " ready" : "") + (b.glow ? " glow" : "") + (b.small ? " small" : ""),
          "data-fight": b.id,
          click: (e: Event) => {
            e.stopPropagation();
            if (b.ready) this.fightPick?.(b.id);
          },
        },
          h("span", { class: "ficon" }, b.icon),
          h("span", { class: "flabel" }, b.label),
          b.count !== undefined ? h("span", { class: "fcount" }, `×${b.count}`) : null,
          b.cost !== undefined ? h("span", { class: "fcost" }, `${b.cost}✦`) : null,
          h("span", { class: "fkey" }, String(i + 1)),
        );
        if (b.cool) btn.style.setProperty("--cool", String(b.cool));
        if (b.hint) btn.title = b.hint;
        return btn;
      }),
    );
  }

  fightLine(text: string): void {
    this.fightLineEl.textContent = text;
    this.fightLineEl.hidden = false;
    this.fightLineEl.classList.remove("pop");
    void this.fightLineEl.offsetWidth; // restart the pop
    this.fightLineEl.classList.add("pop");
    clearTimeout(this.fightLineTimer);
    this.fightLineTimer = window.setTimeout(() => (this.fightLineEl.hidden = true), 2200);
  }

  toast(text: string, kind = "plain"): void {
    this.toastQueue.push({ text, kind });
    if (!this.toastBusy) this.nextToast();
  }

  private nextToast(): void {
    const item = this.toastQueue.shift();
    if (!item) {
      this.toastBusy = false;
      return;
    }
    this.toastBusy = true;
    const el = h("div", { class: `toast ${item.kind}` }, item.text);
    this.toasts.append(el);
    const hold = this.toastQueue.length > 2 ? 1300 : 2400; // hurry up a little when several are waiting
    setTimeout(() => el.classList.add("out"), hold);
    setTimeout(() => {
      el.remove();
      this.nextToast();
    }, hold + 300);
  }

  // ------------------------------------------------------------------ words at the bottom of the screen
  /**
   * One line of words. One press moves on, every time.
   * The whole line shows at once: an earlier build typed it out letter by letter, and a press while it was
   * still typing only finished the line, which looked exactly like the key not working.
   */
  say(text: string, speaker?: string, portrait?: string): Promise<void> {
    return new Promise((resolve) => {
      const t = this.model.t;
      const body = h("p", {}, text);
      const more = h("div", { class: "more" },
        h("span", { class: "key for-keys" }, t("ui.next.keys")), h("span", { class: "key for-pad" }, t("ui.next.pad")),
        h("span", { class: "for-touch" }, t("ui.next.touch")), h("span", {}, t("ui.next")));
      fill(this.sayBox, portrait ? this.face(portrait) : null, h("div", { class: "words" }, speaker ? h("div", { class: "speaker" }, speaker) : null, body), more);
      this.sayBox.hidden = false;
      this.sayCatch.hidden = false;
      this.sayBox.classList.remove("ready");
      void this.sayBox.offsetWidth; // start the little fade again for each new line
      this.sayBox.classList.add("ready");
      this.prompt.hidden = true;
      // A very short guard, so the same press that opened this line (or a bouncing key) cannot also skip it unread.
      const shownAt = performance.now();
      this.sayAdvance = () => {
        if (performance.now() - shownAt < 160) return;
        this.sayAdvance = null;
        this.sayBox.hidden = true;
        this.sayCatch.hidden = true;
        this.sound.play("page");
        resolve();
      };
    });
  }

  async sayAll(lines: string[], speaker?: string, portrait?: string): Promise<void> {
    for (const line of lines) await this.say(line, speaker, portrait);
  }

  private face(url: string): HTMLElement {
    return h("img", { class: "face", src: url, alt: "", draggable: "false" });
  }

  /**
   * A question from someone, with the player's answers under it. It sits where the words sit, so the world stays in view.
   * There is no way to close it without answering: every answer is a fair one and none of them is a trap.
   */
  ask(d: AskData): Promise<number> {
    return new Promise((resolve) => {
      const shownAt = performance.now();
      const pick = (i: number) => {
        if (performance.now() - shownAt < 250) return; // the press that brought the question up must not also answer it
        this.closeLayer();
        this.layer.classList.remove("low");
        this.sound.play("page");
        resolve(i);
      };
      const card = h("div", { class: "card ask" },
        h("div", { class: "ask-head" },
          d.portrait ? this.face(d.portrait) : null,
          h("div", { class: "words" }, d.speaker ? h("div", { class: "speaker" }, d.speaker) : null, h("p", {}, d.text))),
        h("div", { class: "ask-hint" }, this.model.t("ui.choice.hint")),
        h("div", { class: "ask-options" }, ...d.options.map((o, i) => h("button", { class: "btn opt", "data-nav": true, click: () => pick(i) }, o))),
      );
      this.openLayer(card, null);
      this.layer.classList.add("low");
    });
  }

  choose(title: string, options: string[]): Promise<number | null> {
    return new Promise((resolve) => {
      const pick = (i: number | null) => {
        this.closeLayer();
        resolve(i);
      };
      const box = h("div", { class: "card small" }, h("h2", {}, title),
        ...options.map((o, i) => h("button", { class: "btn", "data-nav": true, click: () => pick(i) }, o)));
      this.openLayer(box, () => pick(null), false, true);
    });
  }

  /** The unlock card. Short on purpose: a title, a Sense and the three answers. */
  unlockCard(d: UnlockData): Promise<void> {
    return new Promise((resolve) => {
      const t = this.model.t;
      const close = () => {
        this.closeLayer();
        resolve();
      };
      const row = (label: string, text: string) => h("div", { class: "answer" }, h("div", { class: "answer-label" }, label), h("div", {}, text));
      // the first frame of the sheet, shown at three times its size with hard pixel edges
      const picture = d.picture
        ? h("div", { class: "unlock-picture", style: `width:${d.picture.w}px;height:${d.picture.h}px;background:url("${d.picture.url}") 0 0 no-repeat;` })
        : null;
      const card = h("div", { class: `card unlock ${d.colour}` },
        picture ? h("div", { class: "unlock-frame" }, picture) : null,
        h("h2", {}, d.title),
        d.sense ? h("p", { class: "sense" }, d.sense) : null,
        row(t("ui.unlock.now"), d.now),
        row(t("ui.unlock.where"), d.where),
        d.places ? h("p", { class: "places" }, d.places) : null,
        row(t("ui.unlock.next"), d.next),
        h("button", { class: "btn primary", "data-nav": true, click: close }, t("ui.gotit")),
      );
      this.openLayer(card, close);
      this.sound.play("unlock");
    });
  }

  // ------------------------------------------------------------------ panels
  togglePanel(kind: PanelKind): void {
    if (this.sayAdvance) return;
    if (this.panel === kind) {
      this.closeLayer();
      return;
    }
    if (this.modalCount > 0 && !this.panel) return; // a card or a choice is open, leave it alone
    this.sound.play("tick");
    this.openPanel(kind);
  }

  private openPanel(kind: PanelKind): void {
    const t = this.model.t;
    const body = kind === "bag" ? this.bagBody() : kind === "arts" ? this.artsBody() : kind === "tracker" ? this.trackerBody() : this.menuBody();
    const title = kind === "bag" ? t("ui.bag") : kind === "arts" ? t("ui.arts") : kind === "tracker" ? t("ui.discoveries") : t("ui.menu");
    const panel = h("div", { class: `card panel ${kind}` },
      h("div", { class: "panel-head" }, h("h2", {}, title), h("button", { class: "btn quiet", click: () => this.closeLayer() }, t("ui.close"))),
      body);
    this.openLayer(panel, () => this.closeLayer(), true, true);
    this.panel = kind;
    for (const [k, b] of Object.entries(this.tabs)) b.classList.toggle("on", k === kind);
  }

  private bagBody(): HTMLElement {
    const t = this.model.t;
    const items = this.model.bag();
    if (!items.length) return h("p", { class: "muted" }, t("ui.bag.empty"));
    return h("div", { class: "list" }, ...items.map((it) =>
      h("div", { class: "row" },
        h("div", { class: "row-main" }, h("b", {}, it.name), h("p", {}, it.desc)),
        ...it.uses.map((u) => h("button", { class: "btn primary", "data-nav": true, click: () => { this.closeLayer(); u.run(); } }, u.label)),
      )));
  }

  private artsBody(): HTMLElement {
    const t = this.model.t;
    const arts = this.model.arts();
    if (!arts.length) return h("p", { class: "muted" }, t("ui.arts.empty"));
    const node = (n: ArtEntry["nodes"][number]) =>
      h("div", { class: `node ${n.status} ${n.kind}` },
        h("div", { class: "dot" }, n.status === "learned" ? "" : "?"),
        h("div", {},
          h("b", {}, n.name),
          n.status === "shape" ? null : h("span", { class: "kind" }, t(`ui.arts.kind.${n.kind}`)),
          h("p", {}, n.desc),
          n.status === "open" && n.ways.length ? h("ul", { class: "ways" }, ...n.ways.map((w) => h("li", { class: w.done ? "done" : "" }, w.text))) : null));
    const art = (a: ArtEntry) =>
      h("div", { class: `art ${a.sense?.colour ?? ""}` },
        h("h3", {}, a.name, h("span", { class: "lvl" }, t("ui.arts.level", { level: String(a.level) }))),
        h("div", { class: "xpbar" }, h("i", { style: `width:${Math.round(a.progress * 100)}%` })),
        h("p", { class: "muted" }, a.blurb),
        a.sense ? h("p", { class: "sense" }, h("b", {}, `${t("ui.arts.sense")}: ${a.sense.name}. `), a.sense.desc) : null,
        h("div", { class: "nodes" }, ...a.nodes.map(node)));
    return h("div", { class: "list" }, ...arts.map(art));
  }

  private trackerBody(): HTMLElement {
    const t = this.model.t;
    const d = this.model.tracker();
    return h("div", { class: "list" },
      h("h3", {}, t("ui.disc.new")),
      d.places.length
        ? h("div", {}, ...d.places.map((p) => h("div", { class: "row place" }, h("b", {}, p.name), h("span", {}, t(p.count === 1 ? "ui.disc.things" : "ui.disc.things_many", { n: p.count })))))
        : h("p", { class: "muted" }, t("ui.disc.none")),
      h("h3", {}, `${t("ui.disc.found")}: ${t("ui.disc.count", { n: d.found.length, total: d.total })}`),
      h("div", { class: "found" }, ...d.found.map((f) => h("span", { class: `chip ${f.size}` }, f.name))),
    );
  }

  private menuBody(): HTMLElement {
    const t = this.model.t;
    const s = this.model.settings();
    // Each group of buttons answers in a box right beneath it, so the reply is never off screen.
    const answerBox = () => {
      const out = h("div", { class: "out", hidden: true });
      const show = (...kids: Child[]) => {
        out.replaceChildren(...kids.filter((k): k is HTMLElement | string => !!k));
        out.hidden = false;
        out.scrollIntoView({ block: "nearest" });
      };
      return { out, show };
    };
    const { out, show } = answerBox();
    const { out: saveOut, show: showSave } = answerBox();
    const copy = async (text: string, say: (...kids: Child[]) => void) => {
      try {
        await navigator.clipboard.writeText(text);
        say(h("p", { class: "ok" }, t("ui.menu.copied")));
      } catch {
        const ta = h("textarea", { rows: "5", readonly: true }) as HTMLTextAreaElement;
        ta.value = text;
        say(h("p", {}, t("ui.menu.copy_failed")), ta);
        ta.select();
      }
    };
    let hintLevel = 0;
    const hintBtn = h("button", { class: "btn", "data-nav": true, click: () => {
      const text = this.model.hint(Math.min(2, hintLevel) as 0 | 1 | 2);
      show(h("b", {}, t("ui.menu.hint.title")), h("p", {}, text ?? t("ui.menu.hint.none")));
      if (text && hintLevel < 2) {
        hintLevel += 1;
        hintBtn.textContent = t("ui.menu.hint.more");
      }
    } }, t("ui.menu.hint"));
    const volume = h("input", { type: "range", min: "0", max: "100", step: "5", "data-nav": true, input: () => this.model.setVolume(Number(volume.value) / 100) }) as HTMLInputElement;
    volume.value = String(Math.round(s.volume * 100));
    // the easier hands on setting went with the hands on screens (D68)
    // how a finger walks (D70): one choice of three, the current one lit
    const walkBtns = (["both", "pad", "tap", "stick"] as const).map((w) =>
      h("button", { class: "btn seg" + (s.walk === w ? " on" : ""), "data-nav": true, "data-walk": w, click: () => {
        this.model.setWalk(w);
        this.restStick();
        for (const b of walkBtns) b.classList.toggle("on", b.dataset.walk === w);
      } }, t(WALK_KEYS[w])));
    const importBox = h("textarea", { rows: "3", placeholder: t("ui.menu.import.prompt") }) as HTMLTextAreaElement;
    const loadBtn: HTMLElement = h("button", { class: "btn primary", click: () => {
      const err = this.model.importSave(importBox.value);
      // a save that will not load says why, and the box and the button stay so it can be tried again
      if (err) showSave(h("p", { class: "bad" }, t("ui.menu.import.bad", { why: err })), importBox, loadBtn);
      else this.closeLayer();
    } }, t("ui.menu.import.go"));
    return h("div", { class: "list" },
      h("button", { class: "btn primary", "data-nav": true, "data-first": true, click: () => this.closeLayer() }, t("ui.menu.resume")),
      hintBtn,
      h("button", { class: "btn", "data-nav": true, click: () => void copy(this.model.playLog(), show) }, t("ui.menu.log")),
      h("p", { class: "muted small" }, t("ui.menu.log.note")),
      out,
      h("h3", {}, t("ui.menu.settings")),
      h("label", { class: "slider" }, h("span", {}, t("ui.menu.volume")), volume),
      h("p", { class: "small" }, t("ui.menu.walk")),
      h("div", { class: "segs" }, ...walkBtns),
      h("button", { class: "btn", "data-nav": true, click: () => this.fullscreen(!((document as any).fullscreenElement ?? (document as any).webkitFullscreenElement)) }, t("ui.menu.fullscreen")),
      h("h3", {}, t("ui.menu.save")),
      h("p", { class: "muted small" }, t("ui.menu.autosave")),
      h("button", { class: "btn", "data-nav": true, click: () => void copy(this.model.exportSave(), showSave) }, t("ui.menu.export")),
      h("button", { class: "btn", "data-nav": true, click: () => showSave(importBox, loadBtn) }, t("ui.menu.import")),
      h("button", { class: "btn", "data-nav": true, click: () => showSave(h("p", {}, t("ui.menu.reset.sure")), h("button", { class: "btn danger", click: () => { this.closeLayer(); this.model.reset(); } }, t("ui.menu.reset.yes"))) }, t("ui.menu.reset")),
      saveOut,
      h("h3", {}, t("ui.menu.controls")),
      h("p", { class: "muted small" }, t("ui.controls.keys")),
      h("p", { class: "muted small" }, t("ui.controls.touch")),
      h("p", { class: "muted small" }, t("ui.controls.pad")),
      h("p", { class: "muted small" }, t("ui.build", { build: this.model.build })),
    );
  }

  // ------------------------------------------------------------------ the frame around a hands on interaction
  puzzleChrome(opts: { title: string; help: string; onLeave: () => void; nudge?: (dir: -1 | 1) => void } | null): void {
    // a practice screen takes the finger itself, so the walking layer steps aside
    this.touch.classList.toggle("at-work", !!opts);
    if (!opts) {
      this.chrome.hidden = true;
      this.chrome.replaceChildren();
      this.root.classList.remove("in-puzzle");
      return;
    }
    this.chromeStatus = h("div", { class: "chrome-status" });
    this.chrome.replaceChildren(
      h("div", { class: "chrome-top" }, h("h2", {}, opts.title), h("button", { class: "btn quiet", click: opts.onLeave }, this.model.t("ui.leave"))),
      this.chromeStatus,
      h("div", { class: "chrome-bottom" },
        opts.nudge ? h("button", { class: "btn nudge", pointerdown: (e) => { e.preventDefault(); opts.nudge!(-1); } }, "◀") : null,
        h("p", {}, opts.help),
        opts.nudge ? h("button", { class: "btn nudge", pointerdown: (e) => { e.preventDefault(); opts.nudge!(1); } }, "▶") : null),
    );
    this.chrome.hidden = false;
    this.root.classList.add("in-puzzle");
    this.prompt.hidden = true;
  }

  puzzleStatus(text: string, tone: "plain" | "good" | "warn" = "plain"): void {
    if (!this.chromeStatus) return;
    if (this.chromeStatus.textContent === text) return;
    this.chromeStatus.textContent = text;
    this.chromeStatus.className = `chrome-status ${tone}`;
  }

  // ------------------------------------------------------------------ touch controls
  private restStick: () => void = () => {};
  private fightKeys = window.addEventListener("keydown", (e) => {
    if (this.fightBarEl.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    const n = Number(e.key);
    if (!Number.isInteger(n) || n < 1 || n > this.fightIds.length) return;
    const btn = this.fightBarEl.querySelectorAll<HTMLButtonElement>(".fbtn")[n - 1];
    if (btn?.classList.contains("ready")) this.fightPick?.(this.fightIds[n - 1]!);
    e.preventDefault();
  });

  private buildTouch(): HTMLElement {
    // Tap to walk (D69): touch anywhere on the open world and you walk there; drag to steer; tap a thing to go to it,
    // tap it again to use it. No stick to find with your thumb.
    const zone = h("div", { class: "tap-zone" });
    const mark = h("div", { class: "tap-mark", hidden: true });
    let id: number | null = null;
    const show = (x: number, y: number) => {
      mark.hidden = false;
      mark.style.left = `${x}px`;
      mark.style.top = `${y}px`;
      mark.classList.remove("pop");
      void mark.offsetWidth;
      mark.classList.add("pop");
    };
    // The thumb stick (D70) rests faintly in the corner so it is always there to find (D71).
    // Where the thumb lands it jumps under it, and on lift it goes back to rest.
    const ring = h("div", { class: "stick-ring rest" });
    const knob = h("div", { class: "stick-knob" });
    ring.append(knob);
    const STICK_R = 46, STICK_AT = 14; // how far the knob can lean, and how far a finger must slide before a press becomes a stick
    let start = { x: 0, y: 0 }, stick = false;
    const lean = (x: number, y: number) => {
      let dx = x - start.x, dy = y - start.y;
      const d = Math.hypot(dx, dy);
      if (d > STICK_R) {
        dx = (dx / d) * STICK_R;
        dy = (dy / d) * STICK_R;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const m = Math.min(1, d / STICK_R);
      this.input.setStick(m < 0.18 ? 0 : (dx / STICK_R), m < 0.18 ? 0 : (dy / STICK_R));
    };
    const rest = () => {
      ring.classList.add("rest");
      ring.classList.toggle("pad", this.model.settings().walk === "pad");
      ring.style.left = ring.style.top = "";
      knob.style.transform = "";
      ring.hidden = this.model.settings().walk === "tap";
    };
    rest();
    this.restStick = rest;
    const stickOn = () => {
      stick = true;
      ring.classList.remove("rest");
      ring.hidden = false;
      ring.style.left = `${start.x}px`;
      ring.style.top = `${start.y}px`;
      this.input.tap(start.x, start.y, "cancel"); // a stick takes over from any tapped walk
    };
    zone.addEventListener("pointerdown", (e) => {
      if (id !== null) return;
      id = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      stick = false;
      this.input.noteTouch();
      const mode = this.model.settings().walk;
      if (mode === "stick") return stickOn();
      if (mode === "pad") {
        // the pad stays put (D72): a press on it steers from its middle; a press anywhere else is a tap
        const r = ring.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (Math.hypot(e.clientX - cx, e.clientY - cy) <= r.width / 2 + 18) {
          stick = true;
          start = { x: cx, y: cy };
          this.input.tap(cx, cy, "cancel");
          lean(e.clientX, e.clientY);
          return;
        }
      }
      // tap only and both: walk the moment the finger lands; in both, a slide then turns it into the stick
      show(e.clientX, e.clientY);
      this.input.tap(e.clientX, e.clientY, "down");
    });
    zone.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      const mode = this.model.settings().walk;
      if (mode === "tap") return this.input.tap(e.clientX, e.clientY, "move");
      if (!stick && mode !== "pad" && Math.hypot(e.clientX - start.x, e.clientY - start.y) > STICK_AT) stickOn();
      if (stick) lean(e.clientX, e.clientY);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (stick) {
        stick = false;
        this.input.setStick(0, 0);
        rest();
        return;
      }
      this.input.tap(e.clientX, e.clientY, "up");
    };
    zone.addEventListener("pointerup", end);
    zone.addEventListener("pointercancel", end);
    this.useBtn = h("button", { class: "use", pointerdown: (e) => { e.preventDefault(); this.input.touchPress("use"); } }) as HTMLButtonElement;
    this.lookBtn = h("button", { class: "look", hidden: true, pointerdown: (e) => { e.preventDefault(); this.input.touchPress("look"); } }, this.model.t("verb.look")) as HTMLButtonElement;
    return h("div", { class: "touch" }, zone, mark, ring, this.lookBtn, this.useBtn);
  }

  /**
   * Fill the screen. Browsers only allow this straight after a tap or a key,
   * and are free to say no. If they do, the game carries on in the window it has.
   */
  fullscreen(on: boolean): void {
    const doc = document as any, el = document.documentElement as any;
    const isOn = !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
    if (on === isOn) return;
    try {
      if (on) {
        const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
        if (!req) return;
        Promise.resolve(req.call(el, { navigationUI: "hide" })).catch(() => {});
      } else {
        const exit = doc.exitFullscreen ?? doc.webkitExitFullscreen;
        Promise.resolve(exit?.call(doc)).catch(() => {});
      }
    } catch {
      /* not allowed here: nothing to do */
    }
  }

  // ------------------------------------------------------------------ title and end
  title(hasSave: boolean): Promise<"new" | "continue"> {
    return new Promise((resolve) => {
      const t = this.model.t;
      const go = (what: "new" | "continue") => {
        if (this.root.dataset.device === "touch") this.fullscreen(true);
        this.closeLayer();
        this.root.classList.remove("at-title");
        resolve(what);
      };
      // With a save on the device, a new game has to be asked for twice. One slip must not wipe an evening's play.
      const sure = h("div", { class: "out", hidden: true }, h("p", {}, t("ui.menu.reset.sure")),
        h("button", { class: "btn danger", click: () => go("new") }, t("ui.menu.reset.yes")));
      const askNew = () => {
        if (!hasSave || !sure.hidden) return go("new");
        sure.hidden = false;
      };
      const card = h("div", { class: "card title" },
        h("h1", {}, t("ui.title")),
        h("p", { class: "sub" }, t("ui.subtitle")),
        h("p", {}, t("ui.title.note")),
        h("div", { class: "title-buttons" },
          hasSave ? h("button", { class: "btn primary", "data-nav": true, "data-first": true, click: () => go("continue") }, t("ui.continue")) : null,
          h("button", { class: `btn ${hasSave ? "" : "primary"}`, "data-nav": true, click: askNew }, t("ui.new"))),
        sure,
        h("p", { class: "muted small keys-only" }, t("ui.controls.keys")),
        h("p", { class: "muted small touch-only" }, t("ui.controls.touch")),
        h("p", { class: "muted small" }, t("ui.sound.note")),
        h("p", { class: "muted small" }, t("ui.build", { build: this.model.build })),
      );
      this.root.classList.add("at-title");
      this.openLayer(card, null);
    });
  }

  end(d: EndData): Promise<void> {
    return new Promise((resolve) => {
      const t = this.model.t;
      const answers: Record<string, string> = {};
      const asked = new Map<string, HTMLElement>();
      const q = (id: string, text: string, options: string[]) => {
        const row = h("div", { class: "options" });
        const box = h("div", { class: "question" }, h("p", {}, text), row);
        options.forEach((o) => row.append(h("button", { class: "btn opt", "data-nav": true, click: (e) => {
          answers[id] = o;
          row.querySelectorAll(".opt").forEach((b) => b.classList.remove("picked"));
          (e.currentTarget as HTMLElement).classList.add("picked");
          box.classList.remove("missing");
        } }, o)));
        asked.set(id, box);
        return box;
      };
      let warned = false;
      const note = h("textarea", { rows: "2" }) as HTMLTextAreaElement;
      const out = h("div", { class: "out", hidden: true });
      const close = () => {
        this.closeLayer();
        resolve();
      };
      // The questions belong to the playtest, not to the game: each build asks what its own proof needs to know.
      const card = h("div", { class: "card end" },
        h("h2", {}, t("ui.end.title")),
        h("p", {}, t("ui.end.body")),
        h("p", { class: "muted" }, t("ui.end.stats", { minutes: d.minutes, found: d.found, total: d.total })),
        h("p", { class: "muted" }, t("ui.end.questions")),
        ...END_QUESTIONS.map((eq) => q(eq.id, t(`ui.end.${eq.id}`), eq.answers.map((a) => t(`ui.end.a.${a}`)))),
        h("div", { class: "question" }, h("p", {}, t("ui.end.note")), note),
        out,
        h("div", { class: "title-buttons" },
          h("button", { class: "btn primary", "data-nav": true, click: async () => {
            // A question left blank is pointed out once. A second press sends the log as it is, with the gap named.
            const blank = [...asked].filter(([id]) => !answers[id]);
            if (blank.length && !warned) {
              warned = true;
              for (const [, box] of blank) box.classList.add("missing");
              out.replaceChildren(h("p", { class: "bad" }, t("ui.end.missing")));
              out.hidden = false;
              blank[0]![1].scrollIntoView({ block: "center" });
              return;
            }
            const sent: Record<string, string> = {};
            for (const id of asked.keys()) sent[id] = answers[id] ?? t("ui.end.blank");
            if (note.value.trim()) sent.q7 = note.value.trim();
            const text = d.copy(sent);
            try {
              await navigator.clipboard.writeText(text);
              out.replaceChildren(h("p", { class: "ok" }, t("ui.menu.copied")));
            } catch {
              const ta = h("textarea", { rows: "5", readonly: true }) as HTMLTextAreaElement;
              ta.value = text;
              out.replaceChildren(h("p", {}, t("ui.menu.copy_failed")), ta);
              ta.select();
            }
            out.hidden = false;
          } }, t("ui.end.copy")),
          h("button", { class: "btn", "data-nav": true, click: close }, t("ui.end.keep"))),
      );
      this.openLayer(card, close, true, false, true);
    });
  }
}
