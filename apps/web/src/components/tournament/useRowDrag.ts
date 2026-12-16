import { useEffect, useRef, useState, type PointerEvent } from "react";

/** Closer than this to the edge of the window, the page scrolls along. */
const EDGE = 60;

/**
 * Moves a table row by dragging a handle in it, with mouse, pen or finger. `at` is the gap the row
 * would land in: 0 is above the first row. Keyboard and screen readers need another way to do the
 * same, so the handle itself stays out of their way.
 */
export function useRowDrag(onDrop: (from: number, at: number) => void) {
  const [drag, setDrag] = useState<{ from: number; at: number } | null>(null);
  const now = useRef<{ from: number; at: number; y: number; rows: HTMLCollectionOf<HTMLTableRowElement> } | null>(null);
  const active = drag !== null;

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const step = () => {
      const d = now.current;
      if (!d) return;
      const over = d.y < EDGE ? d.y - EDGE : Math.max(0, d.y - (window.innerHeight - EDGE));
      if (over) window.scrollBy(0, over / 4);
      if (over) locate();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && stop();
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);

  /** Where the row would land now. Measured on every move, not per frame: a quick drop must not use an old place. */
  function locate(y?: number) {
    const d = now.current;
    if (!d) return;
    if (y !== undefined) d.y = y;
    const boxes = [...d.rows].map((r) => r.getBoundingClientRect());
    const below = boxes.findIndex((b) => d.y < b.top + b.height / 2);
    const at = below < 0 ? boxes.length : below;
    if (at === d.at) return;
    d.at = at;
    setDrag({ from: d.from, at });
  }

  function stop() {
    now.current = null;
    setDrag(null);
  }

  /** Right above and right below itself a row does not move. */
  const moves = (d: { from: number; at: number }) => d.at !== d.from && d.at !== d.from + 1;

  return {
    handle: (index: number) => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const body = e.currentTarget.closest("tbody");
        if (!body || e.button !== 0 || now.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        now.current = { from: index, at: index, y: e.clientY, rows: body.rows };
        setDrag({ from: index, at: index });
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => locate(e.clientY),
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        locate(e.clientY);
        const d = now.current;
        stop();
        if (d && moves(d)) onDrop(d.from, d.at);
      },
      onPointerCancel: stop,
    }),
    row: (index: number, count: number) => {
      if (!drag) return undefined;
      if (index === drag.from) return "dragged";
      if (!moves(drag)) return undefined;
      return index === drag.at ? "drop-above" : drag.at === count && index === count - 1 ? "drop-below" : undefined;
    },
  };
}
