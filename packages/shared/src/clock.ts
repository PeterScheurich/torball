// Hybrid logical clock: the DEVICE orders protocol events, not the server ("last number + 1" does
// not work offline). An id = time + counter + device, sortable as text. When a device sees other
// devices' events it advances its clock past them, so its later events sort after them even if its
// system clock runs behind. Verified in the offline prototype (2026-12-15).

export interface Clock {
  tick(): string;
  observe(stamp: string): void;
}

export function createClock(device: string, now: () => number = Date.now): Clock {
  if (!/^[\w-]+$/.test(device)) throw new Error("device id must be [A-Za-z0-9_-]");
  let time = 0;
  let counter = 0;
  const text = () => `${time.toString(36).padStart(9, "0")}-${counter.toString(36).padStart(4, "0")}-${device}`;
  return {
    tick() {
      const t = now();
      if (t > time) {
        time = t;
        counter = 0;
      } else counter++;
      return text();
    },
    observe(stamp) {
      const [t36, c36] = stamp.split("-");
      const t = parseInt(t36 ?? "", 36);
      const c = parseInt(c36 ?? "", 36);
      if (Number.isNaN(t) || Number.isNaN(c)) return;
      if (t > time || (t === time && c > counter)) {
        time = t;
        counter = c;
      }
    },
  };
}

/** Document id of a protocol event of a game. */
export const eventId = (gameId: string, stamp: string) => `event:${gameId}:${stamp}`;
/** Range for allDocs to read a game's events in order. */
export const eventRange = (gameId: string) => ({ startkey: `event:${gameId}:`, endkey: `event:${gameId}:￰` });
