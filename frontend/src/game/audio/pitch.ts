const SEMITONE: Record<string, number> = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };

export function pitchToHz(pitch: string) {
  const m = /^([A-G]#?)(\d)$/.exec(pitch);
  if (!m) throw new Error(`잘못된 음이름: ${pitch}`);
  return 440 * 2 ** ((SEMITONE[m[1]] + 12 * (Number(m[2]) + 1) - 69) / 12);
}
