import { describe, expect, it } from "vitest";
import { clampVolume, DEFAULT_PREFERENCES, parsePreferences } from "./preferences";

describe("saved sound and guest settings", () => {
  it("returns defaults if storage is missing or corrupted", () => {
    for (const value of [null, "invalid", "null", "123", "{}"]) {
      expect(parsePreferences(value)).toEqual(DEFAULT_PREFERENCES);
    }
  });
  it("preserves mute, accompaniment balance and valid guest nickname", () => {
    expect(parsePreferences('{"guestNickname":" 단원 ","volume":0,"backingVolume":35}')).toEqual({
      guestNickname: "단원", volume: 0, backingVolume: 35,
    });
  });
  it("rejects invalid names/types and clamps volume", () => {
    expect(parsePreferences('{"guestNickname":"x","volume":-12,"backingVolume":150}')).toEqual({
      guestNickname: "게스트", volume: 0, backingVolume: 100,
    });
    expect(clampVolume("20")).toBe(100);
    expect(clampVolume(NaN)).toBe(100);
    expect(clampVolume(23.6)).toBe(24);
  });
});
