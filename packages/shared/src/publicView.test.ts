import { test } from "node:test";
import assert from "node:assert/strict";
import { inTeamOrder } from "./names.ts";
import { publicView, type PublicSettings } from "./publicView.ts";

const T = { tournamentId: "t1" };
const docs = (released?: PublicSettings, protocol = true) => [
  { _id: "tournament", docType: "tournament", ...T, name: "Cup", date: "2027-03-06", venue: "Halle", contact: "Petra, 0711 1", secret: "x" },
  ...(released ? [{ _id: "setting:public", docType: "setting", ...T, value: released }] : []),
  { _id: "setting:modules", docType: "setting", ...T, value: { protocol, referees: true } },
  { _id: "team:a", docType: "team", ...T, name: "Alpha", coaches: ["Trainerin"], clubName: "Verein" },
  { _id: "team:b", docType: "team", ...T, name: "Beta" },
  { _id: "player:1", docType: "player", ...T, teamId: "team:a", firstName: "Eva", lastName: "Kern", number: 4, classification: "B1", sighted: false },
  { _id: "referee:1", docType: "referee", ...T, lastName: "Pfeife" },
  { _id: "game:1", docType: "game", ...T, teamA: "team:a", teamB: "team:b", slot: 0, field: 1, refereeId: "referee:1", warning: "intern" },
  { _id: "event:1:01", docType: "event", ...T, gameId: "game:1", type: "START", time: 1, name: "Schreiber" },
  { _id: "event:1:02", docType: "event", ...T, gameId: "game:1", type: "GO", time: 2 },
  { _id: "event:1:03", docType: "event", ...T, gameId: "game:1", type: "G", time: 3, side: "A", player: "player:1" },
];
const all: PublicSettings = { info: true, schedule: true, results: true, rules: true, scorers: true };

test("nothing is public until the lead releases it", () => {
  assert.equal(publicView(docs()), null);
  assert.equal(publicView(docs({ info: false })), null);
  assert.equal(publicView(docs({ scorers: true }, false)), null, "scorers need the protocol");
});

test("each part shows only itself", () => {
  const plan = publicView(docs({ schedule: true }))!;
  assert.equal(plan.games?.length, 1);
  assert.equal(plan.results, undefined);
  assert.equal(plan.info, undefined);
  assert.doesNotMatch(JSON.stringify(plan), /Petra|Kern/);
  const results = publicView(docs({ results: true }))!;
  assert.deepEqual(results.results, [{ gameId: "game:1", a: 1, b: 0, live: true }]);
  assert.doesNotMatch(JSON.stringify(results), /Kern/);
});

test("referees, recorders, coaches, classifications and unknown fields never leave, whatever is released", () => {
  const text = JSON.stringify(publicView(docs(all)));
  assert.doesNotMatch(text, /Pfeife|referee:1|Schreiber|Trainerin|"B1"|sighted"|Verein|secret|intern"/);
  assert.match(text, /Eva Kern/);
});

test("who reached the final is only shown once the results are released", () => {
  const T = { tournamentId: "t" };
  const extra = [
    { _id: "setting:mode", docType: "setting", ...T, value: { groups: 1, finals: 2, third: false, placement: false } },
    { _id: "result:1", docType: "result", ...T, gameId: "game:1", a: 2, b: 1, enteredAt: "2026-01-01" },
    { _id: "game:f", docType: "game", ...T, teamA: "", teamB: "", slot: 1, field: 1, final: { key: "F", a: { place: 1 }, b: { place: 2 }, decides: 1 } },
  ];
  const view = (s: Partial<PublicSettings>) => publicView([...docs(s).filter((d) => d._id !== "setting:modules" && !d._id.startsWith("event:")), ...extra] as never)!;
  const final = (s: Partial<PublicSettings>) => view(s).games!.find((g) => g._id === "game:f")!;
  assert.deepEqual([final({ schedule: true }).teamA, final({ schedule: true }).teamB], ["", ""]);
  assert.deepEqual([final({ results: true }).teamA, final({ results: true }).teamB], ["team:a", "team:b"]);
});

test("teams keep the order in which they were added", () => {
  const list = [{ name: "B", pos: 1 }, { name: "A", pos: 2 }, { name: "Z" }, { name: "C" }];
  assert.deepEqual(inTeamOrder(list).map((x) => x.name), ["C", "Z", "B", "A"]);
});

// Security review 2026-12-17: a document only counts as a setting if it was stored as one.
test("a result sitting on the release's id releases nothing", () => {
  const forged = docs().map((d) => d);
  forged.push({ _id: "setting:public", docType: "result", ...T, value: all } as never);
  assert.equal(publicView(forged), null);
});
