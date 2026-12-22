import { fillText, newReplayVisitor, type ReplayScript, type ReplayStep } from "./replayScripts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function findTarget(name: string): Promise<HTMLElement> {
  for (let i = 0; i < 40; i++) {
    const element = document.querySelector<HTMLElement>(`[data-attr="${name}"]`);
    if (element) return element;
    await wait(100);
  }
  throw new Error(`The shop has no element called ${name}`);
}

/**
 * Play a visitor's steps on the current page with a visible pointer.
 *
 * `moveCursor` draws the pointer. The mouse events carry real coordinates,
 * because session replay draws its own pointer from them and rage click
 * detection compares them.
 */
export async function playReplay(
  script: ReplayScript,
  moveCursor: (x: number, y: number) => void,
  isCancelled: () => boolean
): Promise<void> {
  const visitor = newReplayVisitor();
  let cursor = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

  const glideTo = async (element: HTMLElement) => {
    element.scrollIntoView({ block: "center", behavior: "smooth" });
    await wait(350);
    const box = element.getBoundingClientRect();
    const end = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const start = cursor;
    for (let i = 1; i <= 15; i++) {
      cursor = { x: start.x + ((end.x - start.x) * i) / 15, y: start.y + ((end.y - start.y) * i) / 15 };
      moveCursor(cursor.x, cursor.y);
      (document.elementFromPoint(cursor.x, cursor.y) ?? document.body).dispatchEvent(
        new MouseEvent("mousemove", { bubbles: true, clientX: cursor.x, clientY: cursor.y })
      );
      await wait(25);
    }
  };

  const click = (element: HTMLElement) => {
    const init = { bubbles: true, cancelable: true, clientX: cursor.x, clientY: cursor.y, button: 0 };
    element.dispatchEvent(new PointerEvent("pointerdown", init));
    element.dispatchEvent(new MouseEvent("mousedown", init));
    element.dispatchEvent(new PointerEvent("pointerup", init));
    element.dispatchEvent(new MouseEvent("mouseup", init));
    element.dispatchEvent(new MouseEvent("click", init));
  };

  const run = async (step: ReplayStep) => {
    switch (step.do) {
      case "pause":
        return wait(step.ms);
      case "scroll":
        window.scrollTo({ top: step.to, behavior: "smooth" });
        return wait(700);
      case "click": {
        const element = await findTarget(step.on);
        await glideTo(element);
        click(element);
        return wait(500);
      }
      case "rage": {
        const element = await findTarget(step.on);
        await glideTo(element);
        for (let i = 0; i < 6; i++) {
          click(element);
          await wait(110);
        }
        return;
      }
      case "type": {
        const input = (await findTarget(step.on)) as HTMLInputElement | HTMLTextAreaElement;
        await glideTo(input);
        input.focus();
        const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        // React ignores a plain `input.value = x`, so go through the native setter.
        const setValue = Object.getOwnPropertyDescriptor(prototype, "value")!.set!;
        const text = fillText(step.text, visitor);
        for (let i = 1; i <= text.length; i++) {
          setValue.call(input, text.slice(0, i));
          input.dispatchEvent(new Event("input", { bubbles: true }));
          await wait(45);
        }
      }
    }
  };

  for (const step of script.steps) {
    if (isCancelled()) return;
    await run(step);
  }
}
