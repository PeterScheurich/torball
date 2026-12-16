import { test } from "node:test";
import assert from "node:assert/strict";
import { createClock } from "./clock.ts";

test("stamps sort in order and a lagging clock catches up after observing", () => {
  let t = 1_800_000_000_000;
  const a = createClock("A", () => t);
  const b = createClock("B", () => t - 120_000);
  const sa = [a.tick(), a.tick()];
  t += 1000;
  sa.push(a.tick());
  assert.deepEqual([...sa].sort(), sa);
  for (const s of sa) b.observe(s);
  const sb = b.tick();
  assert.ok(sb > sa[2]!, "B sorts after A despite lagging two minutes");
});

test("device id is restricted", () => {
  assert.throws(() => createClock("a:b"));
});
