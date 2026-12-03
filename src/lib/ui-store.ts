"use client";

import { useSyncExternalStore } from "react";
import type { Transaction } from "./db/types";

type UIState = {
  addOpen: boolean;
  editing: Transaction | null;
  addType: Transaction["type"];
  /** Pre-selected account when adding from an account's page. */
  addAccountId: string | null;
  paletteOpen: boolean;
};

let state: UIState = { addOpen: false, editing: null, addType: "expense", addAccountId: null, paletteOpen: false };
const subs = new Set<() => void>();

function set(patch: Partial<UIState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}

export const ui = {
  openAdd: (type: Transaction["type"] = "expense", accountId: string | null = null) =>
    set({ addOpen: true, editing: null, addType: type, addAccountId: accountId }),
  openEdit: (t: Transaction) => set({ addOpen: true, editing: t, addType: t.type }),
  closeAdd: () => set({ addOpen: false }),
  setPalette: (paletteOpen: boolean) => set({ paletteOpen }),
};

export function useUI<T>(select: (s: UIState) => T): T {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => select(state),
    () => select(state),
  );
}
