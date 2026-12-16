import { test } from "node:test";
import assert from "node:assert/strict";
import { newId } from "./ids.ts";

test("ids look like a UUID and do not repeat", () => {
  const ids = Array.from({ length: 1000 }, newId);
  assert.ok(ids.every((x) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x)));
  assert.equal(new Set(ids).size, 1000);
});
