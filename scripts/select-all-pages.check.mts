// Run: npx tsx scripts/select-all-pages.check.mts
import assert from "node:assert/strict";
import { selectAllPages } from "../src/lib/nexus-admin.server.ts";
const rows = Array.from({ length: 2500 }, (_, i) => i);
const calls: string[] = [];
const all = await selectAllPages<number>(async (from, to) => {
  calls.push(`${from}-${to}`);
  return { data: rows.slice(from, to + 1), error: null };
});
assert.equal(all.length, 2500);
assert.deepEqual(calls, ["0-999", "1000-1999", "2000-2999"]);
const exact = await selectAllPages<number>(async (from, to) => ({ data: rows.slice(0, 1000).slice(from, to + 1), error: null }));
assert.equal(exact.length, 1000);
console.log("selectAllPages: ok");
