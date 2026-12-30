import { useEffect, useRef, useState, type RefObject } from "react";

/** Whether a post's text is cut short where it stands: how much fits is the width it has. */
export function useCut(open: boolean): [RefObject<HTMLParagraphElement | null>, boolean] {
  const [cut, setCut] = useState(false);
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = text.current;
    if (!el || open) return;
    const seen = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 2));
    seen.observe(el);
    return () => seen.disconnect();
  }, [open]);
  return [text, cut];
}
