import type { Note, NoteKey } from "./types";

/** 동작 확인용 악보. 파헬벨 캐논(D장조) 선율 일부를 짧게 옮겼고, 실제 게임 악보로 교체할 예정이다. */
export const DEMO_BPM = 76;
export const BEAT = 60 / DEMO_BPM;

// D장조의 이동도 기준: 도=D, 레=E, 미=F#, 파=G, 솔=A, 라=B, 시=C#
const KEY_BY_NAME: Record<string, NoteKey> = {
  D: "A",
  E: "S",
  "F#": "D",
  G: "F",
  A: "J",
  B: "K",
  "C#": "L",
};

const PHRASE: [pitch: string, beats: number][] = [
  ["F#5", 2], ["E5", 2], ["D5", 2], ["C#5", 2],
  ["B4", 2], ["A4", 2], ["B4", 2], ["C#5", 2],
  ["D5", 1], ["F#5", 1], ["A5", 1], ["G5", 1],
  ["F#5", 1], ["D5", 1], ["F#5", 1], ["E5", 1],
  ["D5", 1], ["B4", 1], ["D5", 1], ["A4", 1],
  ["G4", 1], ["B4", 1], ["A4", 1], ["G4", 1],
  ["F#4", 0.5], ["G4", 0.5], ["A4", 0.5], ["B4", 0.5], ["C#5", 0.5], ["D5", 0.5], ["E5", 0.5], ["F#5", 0.5],
  ["G5", 0.5], ["F#5", 0.5], ["E5", 0.5], ["D5", 0.5], ["C#5", 1], ["E5", 1],
];

export const keyOfPitch = (pitch: string) => KEY_BY_NAME[pitch.replace(/\d/, "")] ?? null;

export const canonDemo: Note[] = (() => {
  let beat = 0;
  return PHRASE.map(([pitch, beats], noteId) => {
    const startTime = beat * BEAT;
    const duration = beats * BEAT;
    const measure = Math.floor(beat / 4) + 1;
    beat += beats;
    return {
      noteId,
      key: keyOfPitch(pitch),
      pitch,
      sounds: [{ pitch, offset: 0, duration }],
      startTime,
      duration,
      measure,
      isRest: false,
    };
  });
})();

export const DEMO_LENGTH = canonDemo.reduce((end, n) => Math.max(end, n.startTime + n.duration), 0);
