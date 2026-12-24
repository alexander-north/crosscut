import assert from "node:assert/strict";
import { test } from "node:test";
import { draftKey, draftStore, forgetDrafts, keepDrafts } from "../src/drafts";

function store() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}
const ann = { id: "a1", name: "Ann" };
const bob = { id: "a12", name: "Bob" };
const draft = (who: typeof ann | null, id: string) =>
  draftKey(who) + ".draft." + id;

test("signed-in drafts move from the tab to the browser without replacing newer ones", () => {
  const local = store();
  const tab = store();
  tab.setItem(draft(ann, "1"), "old");
  tab.setItem(draft(ann, "2"), "stale");
  tab.setItem(draft(bob, "3"), "bob");
  local.setItem(draft(ann, "2"), "newer");
  keepDrafts(ann, local, tab);
  assert.equal(draftStore(ann, local, tab), local);
  assert.equal(local.getItem(draft(ann, "1")), "old");
  assert.equal(local.getItem(draft(ann, "2")), "newer");
  assert.equal(local.getItem(draft(bob, "3")), null);
  assert.equal(tab.length, 1);
});
test("signing out clears only that account, and other open tabs stop writing to the browser", () => {
  const local = store();
  const tab = store();
  keepDrafts(ann, local, tab);
  for (const who of [ann, bob, null]) local.setItem(draft(who, "1"), "work");
  tab.setItem(draft(ann, "2"), "work");
  forgetDrafts(ann, local, tab);
  assert.equal(local.getItem(draft(ann, "1")), null);
  assert.equal(tab.length, 0);
  assert.equal(local.getItem(draft(bob, "1")), "work");
  assert.equal(local.getItem(draft(null, "1")), "work");
  assert.equal(draftStore(ann, local, tab), tab);
  assert.equal(draftStore(null, local, tab), local);
});
