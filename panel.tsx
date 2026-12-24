/**
 * Tweak panel: a scene's engine knobs plus the chat glass, as live sliders.
 * Changes persist in localStorage; Copy exports what differs from the
 * defaults as JSON, ready to bake in.
 */

import { ArrowReloadHorizontalIcon, SlidersHorizontalIcon } from "@hugeicons/core-free-icons";
import { memo, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Accordion } from "./components/arc/accordion/accordion";
import { Button } from "./components/arc/button/button";
import { ConfirmMorph } from "./components/arc/confirm-morph/confirm-morph";
import { CopyButton } from "./components/arc/copy-button/copy-button";
import { Drawer, DrawerContent, DrawerTrigger } from "./components/arc/drawer/drawer";
import { Icon } from "./components/arc/lib/icons";
import { Slider } from "./components/arc/slider/slider";
import { Switch } from "./components/arc/switch/switch";
import { Tooltip } from "./components/arc/tooltip/tooltip";

const GLASS_DEFAULTS = {
  /** Frost behind the chat input, px. */
  blur: 3.5,
  /** How far the liquid glass bends what's behind it, px. */
  refraction: 40,
  /** Size of the refraction ripples: higher is finer. */
  ripple: 0.007,
  /** Opacity multiplier for the glass tint (0: perfectly clear). */
  tint: 0,
  /** Strength of the glass borders and rim highlights (chat box, animal bar, this panel); 1 is full. */
  edge: 0.55,
  radius: 24,
  width: 720,
};

type Glass = typeof GLASS_DEFAULTS;

interface Range {
  kind: "range";
  label: string;
  /** What it does, shown in a tooltip. */
  hint?: string;
  min: number;
  max: number;
  step: number;
  def: number;
  get(): number;
  set(v: number): void;
  disabled?(): boolean;
}

interface Toggle {
  kind: "toggle";
  label: string;
  hint?: string;
  def: boolean;
  get(): boolean;
  set(v: boolean): void;
}

export type Control = Range | Toggle;

type Knobs = Record<string, number | boolean>;

/** What the panel needs from a scene's engine. */
export interface Tunable<T extends Knobs> {
  readonly tuning: T;
  set<K extends keyof T>(key: K, value: T[K]): void;
}

/** Builders for a scene's controls, bound to its engine. */
export interface ControlKit<T extends Knobs> {
  knob(key: keyof T, label: string, min: number, max: number, step: number, hint?: string): Range;
  toggle(key: keyof T, label: string, hint?: string): Toggle;
}

const OPEN_KEY = "ascii-animals:tweaks-open";

function load<T>(storageKey: string): { tuning?: Partial<T>; glass?: Partial<Glass> } {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "{}");
  } catch {
    return {};
  }
}

/** Only the values that differ from their defaults. */
function changed<T extends object>(values: T, defaults: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    if (values[key] !== defaults[key]) out[key] = values[key];
  }
  return out;
}

function applyGlass(g: Glass) {
  const composer = document.querySelector<HTMLElement>(".composer")!;
  composer.style.setProperty("--blur", `${g.blur}px`);
  composer.style.borderRadius = `${g.radius}px`;
  composer.style.width = `min(${g.width}px, calc(100vw - 32px - var(--inset, 0px)))`;
  document.documentElement.style.setProperty("--tint", String(g.tint));
  document.documentElement.style.setProperty("--edge", String(g.edge));
  document.querySelector("#liquid-glass feDisplacementMap")?.setAttribute("scale", String(g.refraction));
  document.querySelector("#liquid-glass feTurbulence")?.setAttribute("baseFrequency", `${g.ripple} ${g.ripple * 1.5}`);
}

/** What the panel shows: one scene's settings, and how to save, copy and reset them. */
interface Scene {
  /** Tells one scene from the next, so its sections start fresh. */
  id: string;
  name: string;
  sections: [string, Control[]][];
  save(): void;
  json(): string;
  /** Back to the defaults. Returns the way back. */
  reset(): () => void;
}

interface RowProps {
  control: Control;
  /** The control's value and whether it's off, as props, so a change redraws its own row and not all thirty. */
  value: number | boolean;
  off: boolean;
  change: () => void;
  save: () => void;
}

const Row = memo(function Row({ control: c, value, off, change, save }: RowProps) {
  if (c.kind === "toggle") {
    const toggle = (
      <div>
        <Switch className="tweaks-switch" label={c.label} checked={value as boolean} onCheckedChange={(on) => { c.set(on); change(); save(); }} />
      </div>
    );
    return c.hint ? <Tooltip side="left" content={c.hint}>{toggle}</Tooltip> : toggle;
  }
  const slider = (
    <div
      onDoubleClick={(e) => {
        // The name is what labels the thumb.
        const name = e.currentTarget.querySelector("[role=slider]")?.getAttribute("aria-labelledby");
        if (!name || (e.target as Element).id !== name || off) return;
        c.set(c.def);
        change();
        save();
      }}
    >
      <Slider label={c.label} min={c.min} max={c.max} step={c.step} value={value as number} disabled={off}
        onValueChange={(v) => { c.set(v); change(); }} onValueCommit={save} />
    </div>
  );
  return c.hint ? <Tooltip side="left" content={`${c.hint} Double-click the name to reset it.`}>{slider}</Tooltip> : slider;
});

function Settings({ sections, save, json, reset }: Scene) {
  // The engine holds the values; this only asks for a fresh look at them.
  const [, change] = useReducer((n: number) => n + 1, 0);
  const undo = useRef<() => void>(undefined);
  return (
    <>
      <div className="tweaks-sections">
        <Accordion
          items={sections.map(([title, controls]) => ({
            title,
            content: <div className="tweaks-rows">{controls.map((c) => <Row key={c.label} control={c} value={c.get()} off={c.kind === "range" && !!c.disabled?.()} change={change} save={save} />)}</div>,
          }))}
        />
      </div>
      <div className="tweaks-actions">
        <ConfirmMorph
          className="tweaks-reset"
          label="Reset"
          icon={<Icon icon={ArrowReloadHorizontalIcon} />}
          prompt="Reset all?"
          confirmLabel="Reset"
          doneLabel="Reset"
          onConfirm={() => { undo.current = reset(); change(); }}
          onUndo={() => { undo.current?.(); change(); }}
        />
        <Tooltip content="Copy settings as JSON">
          <span><CopyButton iconOnly label="Copy settings as JSON" value={json()} /></span>
        </Tooltip>
      </div>
    </>
  );
}

function TweakPanel(scene: Scene) {
  // Closed until someone opens it: first-time visitors see the scene, not the knobs.
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const restored = useRef(open);
  return (
    // Not modal: every change shows live on the scene behind, which stays clear and clickable.
    <Drawer
      modal={false}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        try {
          localStorage.setItem(OPEN_KEY, next ? "1" : "0");
        } catch {
          // Not remembered across visits, that's all.
        }
      }}
    >
      <div className="tweaks-open glass">
        <DrawerTrigger asChild>
          <Button variant="ghost"><Icon icon={SlidersHorizontalIcon} />Tweaks</Button>
        </DrawerTrigger>
      </div>
      <DrawerContent
        className="tweaks"
        title="Tweaks"
        description={`${scene.name}. Changes save as you go.`}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => {
          // Already open on load: leave the focus in the chat box.
          if (restored.current) e.preventDefault();
          restored.current = false;
        }}
        onEscapeKeyDown={(e) => {
          // Escape belongs to the chat box while typing, and to "Reset all?" while it asks.
          const from = e.target as Element;
          if (from.closest(".composer") || from.closest('.tweaks-reset:not([data-state="idle"])')) e.preventDefault();
        }}
      >
        <Settings key={scene.id} {...scene} />
      </DrawerContent>
    </Drawer>
  );
}

let root: Root | undefined;

/**
 * Mounts the panel, or hands it to another scene if it's already up (it stays open, or closed, as it was).
 * `groups` lays out the scene's controls; the chat glass group is added after them. Each scene saves
 * under its own `storageKey`.
 */
export function mountTweakPanel<T extends Knobs>(
  engine: Tunable<T>,
  defaults: T,
  groups: (kit: ControlKit<T>) => [string, Control[]][],
  { storageKey, name }: { storageKey: string; name: string },
) {
  const t = engine.tuning;
  const saved = load<T>(storageKey);
  const glass: Glass = { ...GLASS_DEFAULTS, ...saved.glass };
  for (const [key, value] of Object.entries(saved.tuning ?? {})) {
    if (key in defaults) engine.set(key as keyof T, value as never);
  }
  applyGlass(glass);

  const save = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ tuning: changed(t, defaults), glass: changed(glass, GLASS_DEFAULTS) }));
    } catch {
      // Storage unavailable: tweaks still apply for this visit.
    }
  };

  const kit: ControlKit<T> = {
    knob: (key, label, min, max, step, hint) => ({
      kind: "range", label, min, max, step, hint,
      def: defaults[key] as number,
      get: () => t[key] as number,
      set: (v) => engine.set(key, v as T[typeof key]),
    }),
    toggle: (key, label, hint) => ({
      kind: "toggle", label, hint,
      def: defaults[key] as boolean,
      get: () => t[key] as boolean,
      set: (v) => engine.set(key, v as T[typeof key]),
    }),
  };
  const pane = <K extends keyof Glass>(key: K, label: string, min: number, max: number, step: number, hint: string): Range => ({
    kind: "range", label, min, max, step, hint,
    def: GLASS_DEFAULTS[key],
    get: () => glass[key],
    set: (v) => {
      glass[key] = v;
      applyGlass(glass);
    },
  });

  const sections: [string, Control[]][] = [
    ...groups(kit),
    ["Chat glass", [
      pane("blur", "Blur (px)", 0, 30, 0.5, "How frosted the chat box is: how much it blurs what's behind it."),
      pane("refraction", "Refraction", 0, 150, 1, "How strongly the glass bends what's behind it, like liquid glass (Chrome and Edge only)."),
      pane("ripple", "Ripple", 0.001, 0.04, 0.001, "Size of the refraction ripples: higher is finer and busier, lower is broad and smooth."),
      pane("tint", "Tint", 0, 3, 0.05, "How milky the glass is. 0 is perfectly clear."),
      pane("edge", "Edge", 0, 2, 0.05, "How strong the glass borders and their bright rims are, on the chat box, the animal bar and this panel. 0 hides them."),
      pane("radius", "Corner radius", 0, 48, 1, "How rounded the chat box's corners are."),
      pane("width", "Width", 320, 960, 10, "How wide the chat box is."),
    ]],
  ];

  const put = (tuning: T, panes: Glass) => {
    for (const key of Object.keys(defaults) as (keyof T)[]) engine.set(key, tuning[key]);
    Object.assign(glass, panes);
    applyGlass(glass);
    save();
  };

  if (!root) {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  }
  const scene: Scene = {
    id: storageKey,
    name,
    sections,
    save,
    json: () => JSON.stringify({ tuning: changed(t, defaults), glass: changed(glass, GLASS_DEFAULTS) }, null, 2),
    reset() {
      const before = { tuning: { ...t }, glass: { ...glass } };
      put(defaults, GLASS_DEFAULTS);
      return () => put(before.tuning, before.glass);
    },
  };
  flushSync(() => root!.render(<TweakPanel {...scene} />));
}
