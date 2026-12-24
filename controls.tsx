/**
 * uiarc's segmented control, mounted into the plain-DOM page. Look and feel come from the design tokens
 * page.css sets on each host; behaviour (springs, keyboard, scrolling) is uiarc's own.
 */
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import SegmentedControl from "./components/arc/segmented-control/segmented-control";

export interface Choice {
  value: string;
  label: string;
  /** CSS colour for a dot before the label; none if left out. */
  swatch?: string;
}

interface ChoicesProps {
  label: string;
  choices: Choice[];
  current: string;
  onPick: (value: string) => void;
}

function Choices({ label, choices, current, onPick }: ChoicesProps) {
  const [value, setValue] = useState(current);
  return (
    <SegmentedControl
      label={label}
      value={value}
      onValueChange={(next) => {
        if (next === value) return;
        setValue(next);
        onPick(next);
      }}
      options={choices.map((c) => ({
        value: c.value,
        label: c.label,
        accessory: c.swatch && <span className="dot" style={{ background: c.swatch }} aria-hidden="true" />,
      }))}
    />
  );
}

const choiceRoots = new WeakMap<HTMLElement, { root: Root; mounts: number }>();

/** A segmented control in `host`. Mounting again on the same host starts over with the new choices. */
export function mountChoices(host: HTMLElement, props: ChoicesProps) {
  const entry = choiceRoots.get(host) ?? { root: createRoot(host), mounts: 0 };
  choiceRoots.set(host, entry);
  const key = ++entry.mounts;
  flushSync(() => entry.root.render(<Choices key={key} {...props} />));
}
