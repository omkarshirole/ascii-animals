/**
 * uiarc's React controls, mounted into the plain-DOM page. Look and feel come from the design tokens
 * page.css sets on each host; behaviour (springs, keyboard, scrolling) is uiarc's own.
 */
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Button, type ButtonProps } from "./components/arc/button/button";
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

interface MountedButtonProps extends Omit<ButtonProps, "children"> {
  text?: string;
}

/**
 * A button in `host`, with whatever SVG the host already holds as its icon. Clicks bubble, so listen on
 * the host. `update` merges in new props; a new `text` crossfades while the width springs to fit.
 */
export function mountButton(host: HTMLElement, initial: MountedButtonProps) {
  const icon = host.innerHTML.trim();
  const root = createRoot(host);
  let props = initial;
  let live = true;

  const render = () => {
    const { text, ...rest } = props;
    flushSync(() =>
      root.render(
        <Button type="button" {...rest}>
          {icon && <span dangerouslySetInnerHTML={{ __html: icon }} />}
          {text && <span className="button-text">{text}</span>}
        </Button>,
      ),
    );
  };
  render();

  return {
    focus: () => host.querySelector("button")?.focus(),
    update(next: MountedButtonProps) {
      if (!live) return;
      props = { ...props, ...next };
      render();
    },
    destroy() {
      live = false;
      root.unmount();
    },
  };
}
