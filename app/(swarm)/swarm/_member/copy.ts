/** Puts a text on the clipboard. An app's own browser (Telegram, Instagram) has no clipboard, or refuses it: there the older way still works. */
export async function copied(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const at = document.activeElement as HTMLElement | null;
    const box = document.createElement("textarea");
    box.value = text;
    box.readOnly = true;
    box.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:17px";
    // inside an open window everything else on the page is out of reach
    (at?.closest("dialog") ?? document.body).append(box);
    box.select();
    const done = document.execCommand("copy");
    box.remove();
    at?.focus({ preventScroll: true });
    return done;
  }
}
