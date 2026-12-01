"use client";

import { useSyncExternalStore } from "react";
import type { Transaction } from "./db/types";

type UIState = {
  addOpen: boolean;
  editing: Transaction | null;
  addType: Transaction["type"];
  paletteOpen: boolean;
};

let state: UIState = { addOpen: false, editing: null, addType: "expense", paletteOpen: false };
const subs = new Set<() => void>();

function set(patch: Partial<UIState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}

export const ui = {
  openAdd: (type: Transaction["type"] = "expense") => set({ addOpen: true, editing: null, addType: type }),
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
