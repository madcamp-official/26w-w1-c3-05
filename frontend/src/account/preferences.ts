import { normalizeNickname, validNickname } from "../api/auth";

export type Preferences = { guestNickname: string; volume: number; backingVolume: number };
export const DEFAULT_PREFERENCES: Preferences = { guestNickname: "게스트", volume: 100, backingVolume: 100 };
export const PREFERENCES_KEY = "madchestra.preferences";

export function clampVolume(value: unknown, fallback = 100): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : fallback;
}

export function parsePreferences(raw: string | null): Preferences {
  try {
    const parsed = JSON.parse(raw ?? "null");
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_PREFERENCES };
    return {
      guestNickname: typeof parsed.guestNickname === "string" && validNickname(parsed.guestNickname)
        ? normalizeNickname(parsed.guestNickname) : DEFAULT_PREFERENCES.guestNickname,
      volume: clampVolume(parsed.volume),
      backingVolume: clampVolume(parsed.backingVolume),
    };
  } catch { return { ...DEFAULT_PREFERENCES }; }
}
