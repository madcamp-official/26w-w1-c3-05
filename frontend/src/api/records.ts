import type { Instrument } from "../game/instruments";
import type { Difficulty, JudgmentEvent } from "../game/judgment/rules";
import { request } from "./auth";

/** 음표가 바뀐 악보의 버전. 없으면 1이다. 서버의 backend/app/data/catalog.json에도 새 버전을 추가한다 */
const VERSIONS: Partial<Record<`${Instrument}-${Difficulty}`, number>> = {};

export const chartIdOf = (instrument: Instrument, difficulty: Difficulty) =>
  `canon-${instrument}-${difficulty}-v${VERSIONS[`${instrument}-${difficulty}`] ?? 1}`;

/** API 명세서 API-04의 요청. 점수는 보내지 않고 서버가 판정으로 다시 계산한다 */
export type PlayResult = {
  play_id: string;
  mode: "LIVE";
  instrument: Instrument;
  difficulty: Difficulty;
  chart_id: string;
  judgments: readonly JudgmentEvent[];
};
export type SavedRecord = { record: { score: number; result: "CLEAR" | "GAME_OVER" }; is_new_instrument_best: boolean };

export const saveRecord = (token: string, body: PlayResult) => request<SavedRecord>("/records", "POST", body, token);
