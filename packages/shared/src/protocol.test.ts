import { test } from "node:test";
import assert from "node:assert/strict";
import type { ConfirmationDoc, EventDoc } from "./documents.ts";
import { begunGames, deadlineNow, deviceOf, effectiveEvents, gameResults, lastUndoable, playedSeconds, protocolResult, protocolState, scorers } from "./protocol.ts";
import { DEFAULT_RULES } from "./rules.ts";

let n = 0;
/** Event number `n` at second `at`. */
function ev(type: EventDoc["type"], rest: Partial<EventDoc> = {}, at = 0): EventDoc {
  return { _id: `event:game:g:${String(++n).padStart(4, "0")}-0-dev`, docType: "event", tournamentId: "t", gameId: "game:g", type, time: at * 1000, ...rest };
}
const A = { side: "A" } as const;
const B = { side: "B" } as const;
const state = (events: EventDoc[], rules = {}, c: ConfirmationDoc[] = []) => protocolState(events, { ...DEFAULT_RULES, ...rules }, c);
const lead = (kind: ConfirmationDoc["kind"], rest = {}): ConfirmationDoc => ({
  _id: `confirmation:game:g:${String(++n).padStart(4, "0")}-0-lead`, docType: "confirmation", tournamentId: "t", gameId: "game:g", kind, time: 0, ...rest,
});

test("goals count, an own goal for the other side; UNDO annuls, UNDO of UNDO revives", () => {
  const g1 = ev("G", A);
  const g2 = ev("G", B);
  const own = ev("G", { ...B, ownGoal: true });
  const u1 = ev("UNDO", { corrects: g2._id });
  assert.deepEqual(state([g1, g2, own, u1]).goals, { A: 2, B: 0 });
  assert.deepEqual(state([g1, g2, own, u1, ev("UNDO", { corrects: u1._id })]).goals, { A: 2, B: 1 });
  assert.equal(deviceOf(g1._id), "dev");
});

test("order comes from the ids; a correction stands where the original stood", () => {
  const w1 = ev("W", { ...A, player: "p1" });
  const w2 = ev("W", { ...A, player: "p2" });
  const fix = ev("W", { ...A, player: "p2", corrects: w1._id });
  assert.deepEqual(effectiveEvents([fix, w2, w1]).map((e) => e._id), [fix._id, w2._id]);
  assert.deepEqual(state([w1, w2, fix]).throws.A, { player: "p2", count: 2 });
  assert.equal(lastUndoable([w2, w1])?._id, w2._id);
});

test("corrected twice, struck out, corrected on two devices at once: the event never counts double", () => {
  const g = ev("G", { ...A, player: "p1" });
  const g2 = ev("G", { ...A, player: "p2", corrects: g._id });
  const g3 = ev("G", { ...A, player: "p3", corrects: g2._id });
  assert.deepEqual(effectiveEvents([g, g2, g3]).map((e) => e.player), ["p3"]);
  assert.equal(state([g, g2, g3, ev("UNDO", { corrects: g3._id })]).goals.A, 0);
  const other = ev("G", { ...A, player: "p4", corrects: g._id });
  assert.deepEqual(effectiveEvents([g, g2, other]).map((e) => e.player), ["p4"]);
});

test("the clock: stops, half-time, a running clock, and an undone stop", () => {
  const go = ev("GO", {}, 100);
  const stop = ev("STOP", { clock: 30 }, 131);
  assert.equal(playedSeconds(state([go]), 110_000), 10);
  assert.equal(state([go, stop]).played, 30, "the recorded clock wins");
  assert.equal(playedSeconds(state([go, stop, ev("UNDO", { corrects: stop._id })]), 150_000), 50);
  const second = state([go, stop, ev("B")]);
  assert.deepEqual([second.period, second.played, second.paused, second.swapped], ["2", 0, true, true]);
  assert.equal(state([go, stop, ev("B")], { sideChange: false }).swapped, false);
});

test("three throws in a row warn, the fourth is a foul; a goal is a throw unless it belongs to one", () => {
  const p = { ...A, player: "p1" };
  const three = [ev("W", p), ev("G", p), ev("W", p)];
  assert.deepEqual(state(three).hints.filter((h) => h.id.includes("hrow")), [{ id: "thirdThrow", side: "A" }]);
  const added = ev("G", { ...p, throwId: three[2]!._id });
  assert.equal(state([...three, added]).throws.A.count, 3);
  assert.equal(state([...three, ev("W", p)]).hints.find((h) => h.id === "tooManyThrows")?.n, 4);
  assert.equal(state([...three, ev("W", { ...A, player: "p2" })]).throws.A.count, 1);
  assert.equal(state([...three, ev("B")]).throws.A.count, 3, "half-time does not reset it");
});

test("third foul: penalty due until it is recorded; a free throw leaves the fouls", () => {
  const f = () => ev("F", A);
  const three = [f(), f(), f()];
  assert.ok(state(three).hints.some((h) => h.id === "penaltyDue"));
  assert.equal(state([...three, ev("S", A)]).fouls.A, 3);
  assert.equal(state([...three, ev("P", A)]).fouls.A, 0);
});

test("eight seconds: neutral after a throw, for a side after control, and also with the clock stopped for a penalty", () => {
  const go = ev("GO", {}, 0);
  const w = ev("W", A, 10);
  assert.deepEqual(deadlineNow(state([go, w]), 12_000), { kind: "throw", since: 10_000, left: 6 });
  assert.equal(deadlineNow(state([go, w, ev("K", B, 13)]), 15_000)?.side, "B");
  assert.equal(deadlineNow(state([go, w, ev("STOP", {}, 12)]), 13_000), undefined);
  const p = [go, ev("P", A, 20), ev("STOP", {}, 20)];
  assert.deepEqual(deadlineNow(state(p), 23_000), { kind: "P", side: "B", since: 20_000, left: 5 });
  assert.equal(deadlineNow(state([...p, ev("W", B, 25)]), 26_000), undefined);
});

test("substitutions change the court; at half-time they are free", () => {
  const line = ev("LINEUP", { ...A, players: ["1", "2", "3"] });
  const sub = (out: string, player: string) => ev("E", { ...A, playerOut: out, player });
  const s = state([line, sub("1", "4"), ev("GO"), sub("2", "5"), ev("B"), sub("3", "6")]);
  assert.deepEqual(s.court.A, ["4", "5", "6"]);
  assert.equal(s.substitutions.A, 0);
  assert.equal(state([line, ev("GO"), sub("2", "5")]).substitutions.A, 1);
});

test("overtime, silver goal, shoot-out", () => {
  const rules = { overtime: true };
  const go = ev("GO");
  assert.ok(state([go, ev("END")], rules).hints.some((h) => h.id === "undecided"));
  const v2 = state([go, ev("OT"), ev("G", A), ev("OT")], rules);
  assert.equal(v2.period, "V2");
  assert.ok(v2.hints.some((h) => h.id === "silverGoal"));
  const fw = ev("FW", { ...B, player: "x" });
  const s = state([go, fw, ev("G", { ...B, player: "x", throwId: fw._id })], rules);
  assert.deepEqual([s.period, s.goals.B], ["FW", 1]);
});

test("result: live with the first goal, 0:0 only at the end, final when closed - or confirmed", () => {
  const go = ev("GO");
  const end = ev("END");
  const fin = ev("FIN", { name: "Eva" });
  const result = (events: EventDoc[], rules = {}, c: ConfirmationDoc[] = []) => protocolResult("g", state(events, rules, c), { confirmProtocol: false, ...rules });
  assert.equal(result([go]), undefined);
  assert.equal(result([go, ev("G", A)])?.live, true);
  assert.deepEqual(result([go, end]), { gameId: "g", a: 0, b: 0, fromProtocol: true });
  assert.equal(result([go, end, fin])?.final, true);
  assert.equal(result([go, end, fin], { confirmProtocol: true })?.final, undefined);
  assert.equal(result([go, end, fin], { confirmProtocol: true }, [lead("confirm")])?.final, true);
});

test("after closing nothing counts any more, until the lead opens it again; a ruling sets the result", () => {
  const base = [ev("GO"), ev("END"), ev("FIN")];
  const late = ev("G", A);
  assert.equal(state([...base, late]).goals.A, 0);
  const reopen = lead("reopen");
  const more = [...base, late, ev("G", B)];
  const s = state(more, {}, [reopen]);
  assert.deepEqual([s.closed, s.goals], [false, { A: 0, B: 1 }]);
  const ruled = gameResults({ rules: DEFAULT_RULES, entered: [], events: more, confirmations: [reopen, lead("ruling", { a: 5, b: 0 })] });
  assert.deepEqual(ruled.get("game:g"), { gameId: "game:g", a: 5, b: 0, final: true, fromProtocol: true });
});

test("scorers: own goals do not count", () => {
  const events = [ev("G", { ...A, player: "x" }), ev("G", { ...B, player: "y", ownGoal: true }), ev("G", { ...A, player: "x" })];
  assert.deepEqual(scorers(events), [{ player: "x", goals: 2 }]);
});

test("a game has begun with its protocol, also at 0:0, and not if that was taken back", () => {
  const go = ev("GO");
  assert.deepEqual([...begunGames(new Map(), [go])], ["game:g"]);
  assert.deepEqual([...begunGames(new Map([["game:x", {}]]), [])], ["game:x"]);
});
