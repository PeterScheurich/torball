// Security review 2026-12-17: password checks cost a lot of computing time on purpose. Their time must
// not tell whether an account exists, and many of them at once must not stall the server.
import { test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { dummyHash, hashPassword } from "./auth.ts";
import { createGate } from "./gate.ts";

test("an unknown address costs as much time as a real password", async () => {
  // Cost 10 against 12 made an unknown address about four times faster - measurable from outside.
  assert.equal(bcrypt.getRounds(dummyHash), bcrypt.getRounds(await hashPassword("ein-langes-beispiel-passwort")));
});

const later = () => {
  let done!: () => void;
  const p = new Promise<void>((r) => (done = r));
  return { p, done };
};

test("only a few checks run at once, a few more wait, the rest is refused at once", async () => {
  const gate = createGate(2, 1);
  let running = 0;
  let most = 0;
  const holds = [later(), later(), later()];
  const work = (i: number) =>
    gate(async () => {
      running++;
      most = Math.max(most, running);
      await holds[i]!.p;
      running--;
      return i;
    });
  const a = work(0);
  const b = work(1);
  const c = work(2); // waits
  await assert.rejects(work(0), (e: { status?: number; message?: string }) => e.status === 429 && /busy/i.test(e.message ?? ""));
  holds[0]!.done();
  holds[1]!.done();
  holds[2]!.done();
  assert.deepEqual(await Promise.all([a, b, c]), [0, 1, 2]);
  assert.equal(most, 2);
});

test("a failing check frees its place", async () => {
  const gate = createGate(1, 0);
  await assert.rejects(gate(async () => Promise.reject(new Error("boom"))), /boom/);
  assert.equal(await gate(async () => "next"), "next");
});
