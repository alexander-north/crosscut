import type { Design } from "./model";
import type { Document } from "./projects";

export type Account = { id: string; name: string };
export type Draft = { design: Design; base?: Document };
export type Store = Pick<
  Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem"
>;

const signedIn = "crosscut.draftOwner.1";
const legacy = "crosscut.session.1";

export function draftKey(owner: Account | null) {
  return "crosscut.pending.1." + (owner?.id ?? "guest");
}
function keys(store: Store, prefix: string) {
  return Array.from({ length: store.length }, (_, i) => store.key(i)!).filter(
    (k) => k.startsWith(prefix),
  );
}

// Signed-in drafts stay in this browser until sign-out. A tab still open after
// its account signed out elsewhere keeps its work to itself.
export function draftStore(
  owner: Account | null,
  local: Store = localStorage,
  tab: Store = sessionStorage,
) {
  return !owner || local.getItem(signedIn) === owner.id ? local : tab;
}

// On sign-in, move this tab's drafts to where a later visit can find them.
export function keepDrafts(
  owner: Account,
  local: Store = localStorage,
  tab: Store = sessionStorage,
) {
  local.setItem(signedIn, owner.id);
  for (const key of keys(tab, draftKey(owner) + ".")) {
    if (local.getItem(key) === null) local.setItem(key, tab.getItem(key)!);
    tab.removeItem(key);
  }
}

// Sign-out leaves none of the account's unsaved work behind.
export function forgetDrafts(
  owner: Account,
  local: Store = localStorage,
  tab: Store = sessionStorage,
) {
  if (local.getItem(signedIn) === owner.id) local.removeItem(signedIn);
  for (const store of [local, tab])
    for (const key of keys(store, draftKey(owner) + ".")) store.removeItem(key);
  tab.removeItem(legacy);
}
