import { gradeOf } from "../game/judgment/rules";
import type { Board } from "../game/usePerformance";
import "./Result.css";

const ROWS = ["PERFECT", "GREAT", "GOOD", "WRONG", "MISS"] as const;

type Props = {
  board: Board;
  /** 인내심이 바닥나서 끝났는지 */
  over: boolean;
  onRetry: () => void;
  onClose: () => void;
};

/** 곡이 끝난 뒤의 결과 화면. 등급을 맨 위 가운데에 크게 보여 준다. */
export function Result({ board, over, onRetry, onClose }: Props) {
  const grade = gradeOf(board.score);
  return (
    <section className="result-screen" role="dialog" aria-label="연주 결과">
      {over && <p className="result-over">GAME OVER</p>}
      <p className="result-grade" data-grade={grade} aria-label={`${grade}등급`}>
        {grade}
      </p>
      <dl className="result-score">
        <dt>SCORE</dt>
        <dd>{board.score.toLocaleString()}</dd>
      </dl>
      <div className="result-sub">
        <dl>
          <dt>ACCURACY</dt>
          <dd>{(board.score / 1000).toFixed(1)}%</dd>
        </dl>
        <dl>
          <dt>MAX COMBO</dt>
          <dd>{board.maxCombo}</dd>
        </dl>
      </div>
      <dl className="result-counts">
        {ROWS.map((name) => (
          <div key={name} data-judgment={name}>
            <dt>{name}</dt>
            <dd>{board.counts[name]}</dd>
          </div>
        ))}
      </dl>
      <div className="result-actions">
        <button className="primary" onClick={onRetry}>
          다시 연주 (Space)
        </button>
        <button onClick={onClose}>닫기</button>
      </div>
    </section>
  );
}
