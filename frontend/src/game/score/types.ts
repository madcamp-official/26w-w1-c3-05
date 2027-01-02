export type NoteKey = "A" | "S" | "D" | "F" | "J" | "K" | "L" | ";";

/** docs/architecture/architecture.md의 음표 데이터 형식과 같다. */
export type Note = {
  noteId: number;
  key: NoteKey | null;
  pitch: string;
  sounds: { pitch: string; offset: number; duration: number }[];
  startTime: number;
  duration: number;
  measure: number;
  isRest: boolean;
};
