import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "../api/auth";
import { type PlayResult, type SavedRecord, chartIdOf, saveRecord } from "../api/records";
import type { Instrument } from "./instruments";
import type { Difficulty } from "./judgment/rules";
import type { Board, Status } from "./usePerformance";

export type SaveState = { step: "saving" } | { step: "saved"; saved: SavedRecord } | { step: "failed"; message: string; retry?: () => void };

type Options = {
  status: Status;
  board: Board;
  instrument: Instrument;
  level: Difficulty;
  /** 처음부터 실전 규칙으로 친 판인지 */
  official: boolean;
  /** 회원 토큰. 게스트이면 null */
  token: string | null;
};

/** 공연 한 번의 결과를 회원 계정으로 한 번 저장한다. */
export function useSaveResult(options: Options): SaveState | null {
  const [state, setState] = useState<SaveState | null>(null);
  const latest = useRef(options);
  latest.current = options;
  /** 지금 결과 창에 보이는 판. 늦게 온 지난 판의 응답을 버리는 데 쓴다 */
  const shown = useRef<string | null>(null);

  const send = useCallback((token: string, body: PlayResult) => {
    setState({ step: "saving" });
    saveRecord(token, body)
      .then((saved) => shown.current === body.play_id && setState({ step: "saved", saved }))
      .catch((error: unknown) => {
        if (shown.current !== body.play_id) return;
        const expired = error instanceof ApiError && error.status === 401;
        // 같은 play_id로 다시 보내므로 이미 저장됐어도 두 번 저장되지 않는다
        setState(expired ? { step: "failed", message: "로그인이 만료됐어요. 다시 로그인해 주세요." } : { step: "failed", message: errorMessage(error), retry: () => send(token, body) });
      });
  }, []);

  const { status, token } = options;
  /** 끝났지만 아직 보낼 계정이 없는 판 */
  const pending = useRef<PlayResult | null>(null);
  useEffect(() => {
    shown.current = null;
    pending.current = null;
    setState(null);
    const { board, instrument, level, official } = latest.current;
    if ((status !== "clear" && status !== "over") || !official) return;
    pending.current = { play_id: crypto.randomUUID(), mode: "LIVE", instrument, difficulty: level, chart_id: chartIdOf(instrument, level), judgments: board.judgments };
  }, [status]);
  // 회원이면 끝나자마자 보낸다. 게스트는 결과 창에서 로그인하거나 가입한 순간 그 계정으로 보낸다
  useEffect(() => {
    const body = pending.current;
    if (!body || !token) return;
    pending.current = null;
    shown.current = body.play_id;
    send(token, body);
  }, [status, token, send]);

  return state;
}
