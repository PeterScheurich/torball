import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYBOARD, keyOf, NO_INPUT, press, type Command, type InputState } from "./protocolInput.ts";

/** Types a row of keys and returns the commands. */
function type(keys: string, singleDigit = true): { commands: Command[]; state: InputState } {
  let state = NO_INPUT;
  const commands: Command[] = [];
  for (const k of keys.split(",")) {
    const r = press(state, KEYBOARD[k]!, singleDigit);
    state = r.state;
    if (r.command) commands.push(r.command);
  }
  return { commands, state };
}

test("one-digit shirts book with the last digit, and the team stays chosen", () => {
  assert.deepEqual(type("a,3,g,4,k").commands, [
    { do: "book", side: "A", action: "throw", numbers: ["3"] },
    { do: "book", side: "A", action: "goal", numbers: ["4"] },
    { do: "book", side: "A", action: "control", numbers: [] },
  ]);
  assert.deepEqual(type("b,e,2,5").commands, [{ do: "book", side: "B", action: "substitution", numbers: ["2", "5"] }]);
});

test("two-digit shirts need Enter", () => {
  assert.deepEqual(type("a,1,2", false).commands, []);
  assert.deepEqual(type("a,1,2,Enter", false).commands, [{ do: "book", side: "A", action: "throw", numbers: ["12"] }]);
  assert.deepEqual(type("a,e,0,7,Enter,1,1,Enter", false).commands, [{ do: "book", side: "A", action: "substitution", numbers: ["7", "11"] }]);
});

test("nothing is booked without a team; clock wins over an open input; undo first takes back the input", () => {
  assert.deepEqual(type("g,3").commands, []);
  assert.deepEqual(type("a,g, ").commands, [{ do: "clock" }]);
  assert.deepEqual(type("a,g,Backspace").commands, []);
  assert.deepEqual(type("a,g,Backspace,Backspace").commands, [{ do: "undo" }]);
  assert.equal(keyOf("goal"), "G");
});
