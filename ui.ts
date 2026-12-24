/** Page chrome: the greeting and the chat composer. */
import { mountButton } from "./controls";

/** A greeting by the local time: "Good morning, Omkar" … "Still up, Omkar?" after 10pm. */
export function greetingFor(name: string, date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return `Good morning, ${name}`;
  if (h >= 12 && h < 17) return `Good afternoon, ${name}`;
  if (h >= 17 && h < 22) return `Good evening, ${name}`;
  return `Still up, ${name}?`;
}

/** Greet by the time of day, and keep it current if the page stays open. */
export function mountGreeting(name: string) {
  const el = document.querySelector<HTMLElement>(".greeting");
  if (!el) return;
  const update = () => (el.textContent = greetingFor(name));
  update();
  setInterval(update, 60_000);
}

/** UI only: a submit fires a `chat:submit` event on the form for whatever backend gets wired up. */
export function mountComposer() {
  const form = document.querySelector<HTMLFormElement>(".composer")!;
  const prompt = form.querySelector("textarea")!;
  const host = (name: string) => form.querySelector<HTMLElement>(name)!;
  mountButton(host(".add"), { variant: "secondary", text: "Add tabs or files", "aria-label": "Add tabs or files" });
  mountButton(host(".voice"), { variant: "ghost", iconOnly: true, "aria-label": "Voice input" });
  const send = mountButton(host(".send"), { type: "submit", iconOnly: true, disabled: true, "aria-label": "Send" });

  function fit() {
    prompt.style.height = "auto";
    prompt.style.height = `${prompt.scrollHeight}px`;
    // Scroll only once it hits its max height; below that it just grows.
    prompt.style.overflowY = prompt.scrollHeight > prompt.clientHeight + 1 ? "auto" : "hidden";
    send.update({ disabled: prompt.value.trim() === "" });
  }

  prompt.addEventListener("input", fit);
  // Ready to type on load where there's a mouse; on a phone that would throw the keyboard up.
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) prompt.focus({ preventScroll: true });
  prompt.addEventListener("keydown", (e) => {
    // Enter sends, Shift+Enter is a newline; leave Enter alone mid-IME composition.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = prompt.value.trim();
    if (!text) return;
    form.dispatchEvent(new CustomEvent("chat:submit", { detail: { text } }));
    prompt.value = "";
    fit();
  });
}
