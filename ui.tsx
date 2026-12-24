/** Page chrome: the greeting and the chat composer. */
import { ArrowUp02Icon, Mic01Icon, PlusSignIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "./components/arc/button/button";
import { Icon } from "./components/arc/lib/icons";
import { TextReveal } from "./components/arc/text-reveal/text-reveal";
import { Textarea } from "./components/arc/textarea/textarea";
import { Tooltip } from "./components/arc/tooltip/tooltip";

/** A greeting by the local time: "Good morning, Omkar" … "Still up, Omkar?" after 10pm. */
export function greetingFor(name: string, date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return `Good morning, ${name}`;
  if (h >= 12 && h < 17) return `Good afternoon, ${name}`;
  if (h >= 17 && h < 22) return `Good evening, ${name}`;
  return `Still up, ${name}?`;
}

/** Greet by the time of day, and keep it current if the page stays open: only words that change animate again. */
export function mountGreeting(name: string) {
  const root = createRoot(document.querySelector<HTMLElement>(".greeting-host")!);
  const update = () => root.render(<TextReveal as="h1" className="greeting" text={greetingFor(name)} />);
  update();
  setInterval(update, 60_000);
}

function Composer({ form }: { form: HTMLFormElement }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [empty, setEmpty] = useState(true);

  function fit() {
    const prompt = field.current!;
    prompt.style.height = "auto";
    prompt.style.height = `${prompt.scrollHeight}px`;
    // Scroll only once it hits its max height; below that it just grows.
    prompt.style.overflowY = prompt.scrollHeight > prompt.clientHeight + 1 ? "auto" : "hidden";
    setEmpty(prompt.value.trim() === "");
  }

  useEffect(() => {
    const prompt = field.current!;
    // Ready to type on load where there's a mouse; on a phone that would throw the keyboard up.
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) prompt.focus({ preventScroll: true });
    // The form is this React root's host, so its own submit event never reaches React.
    const submit = (e: SubmitEvent) => {
      e.preventDefault();
      const text = prompt.value.trim();
      if (!text) return;
      form.dispatchEvent(new CustomEvent("chat:submit", { detail: { text } }));
      prompt.value = "";
      fit();
    };
    form.addEventListener("submit", submit);
    return () => form.removeEventListener("submit", submit);
  }, [form]);

  return (
    <>
      <div className="composer-field">
        <Icon icon={Search01Icon} size={20} className="composer-search" />
        <Textarea
          ref={field}
          label="Ask anything"
          name="prompt"
          rows={1}
          placeholder="Ask anything..."
          onInput={fit}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter is a newline; leave Enter alone mid-IME composition.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              form.requestSubmit();
            }
          }}
        />
      </div>
      <div className="composer-bar">
        <Button type="button" variant="secondary" aria-label="Add tabs or files">
          <Icon icon={PlusSignIcon} />
          <span className="button-text">Add tabs or files</span>
        </Button>
        <div className="tools">
          <Tooltip content="Voice input">
            <Button type="button" variant="ghost" iconOnly aria-label="Voice input"><Icon icon={Mic01Icon} size={20} /></Button>
          </Tooltip>
          <Tooltip content="Send">
            <Button type="submit" iconOnly disabled={empty} aria-label="Send"><Icon icon={ArrowUp02Icon} size={20} /></Button>
          </Tooltip>
        </div>
      </div>
    </>
  );
}

/** UI only: a submit fires a `chat:submit` event on the form for whatever backend gets wired up. */
export function mountComposer() {
  const form = document.querySelector<HTMLFormElement>(".composer")!;
  flushSync(() => createRoot(form).render(<Composer form={form} />));
}
