// A small gate for expensive work (password checks, security review 2026-12-17).
// A password check takes a few hundred milliseconds of computing time on purpose. Sent by the hundred
// from many addresses at once, they would stall everything else the server does. The gate lets only a
// few run at once and a few more wait; whatever comes on top is refused at once with 429 - that costs
// nothing - and the person simply tries again a moment later.
import { HttpError } from "./errors.ts";

export function createGate(max: number, waiting: number) {
  let running = 0;
  const queue: (() => void)[] = [];
  return async function run<T>(work: () => Promise<T>): Promise<T> {
    if (running >= max) {
      if (queue.length >= waiting) throw new HttpError(429, "The server is busy, please try again in a moment");
      await new Promise<void>((go) => queue.push(go));
    } else running++;
    try {
      return await work();
    } finally {
      // Hand the place on directly, or give it back.
      const next = queue.shift();
      if (next) next();
      else running--;
    }
  };
}
