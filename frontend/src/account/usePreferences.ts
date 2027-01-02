import { useState } from "react";
import { parsePreferences, PREFERENCES_KEY, type Preferences } from "./preferences";
import { readStorage, writeStorage } from "./storage";

export function usePreferences() {
  const [preferences, setPreferences] = useState(() => parsePreferences(readStorage(PREFERENCES_KEY)));
  function update(patch: Partial<Preferences>) {
    const next = { ...preferences, ...patch };
    setPreferences(next);
    writeStorage(PREFERENCES_KEY, JSON.stringify(next));
  }
  return { preferences, update };
}
export type PreferenceState = ReturnType<typeof usePreferences>;
