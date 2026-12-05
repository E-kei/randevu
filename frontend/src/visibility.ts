import { createContext, useContext } from "react";

// Ids of list rows currently on screen. `null` = not inside a tracked list → always visible.
export const VisibleContext = createContext<Set<string> | null>(null);

export function useIsVisible(id: string) {
  const set = useContext(VisibleContext);
  return set === null ? true : set.has(id);
}
