import { useCallback, useRef, useState } from "react";

/**
 * A live region that announces what just happened ("Mannschaft hinzugefügt.").
 * Two details matter for screen readers:
 *  - the region is in the DOM BEFORE the message (an element that appears together with its text is
 *    often not announced), so it always renders, empty;
 *  - the same text twice in a row changes nothing in the DOM and would not be announced again, so
 *    `announce` clears first and sets the text a moment later (setTimeout, not requestAnimationFrame:
 *    that never fires in a background tab).
 */
export function useNotice() {
  const [message, setMessage] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const announce = useCallback((text: string) => {
    setMessage("");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(text), 0);
  }, []);
  return { message, announce };
}

export function SaveNotice({ message }: { message: string }) {
  return (
    <p role="status" className="notice">
      {message}
    </p>
  );
}
