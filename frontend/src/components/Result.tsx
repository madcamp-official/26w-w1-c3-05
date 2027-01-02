import { gradeOf } from "../game/judgment/rules";
import type { Board } from "../game/usePerformance";
import "./Result.css";

const ROWS = [
  ["PERFECT", "Perfect"],
  ["GREAT", "Great"],
  ["GOOD", "Good"],
  ["WRONG", "Wrong"],
  ["MISS", "Miss"],
] as const;

type Props = {
  board: Board;
  /** 인내심이 바닥나서 끝났는지 */
  over: boolean;
  onRetry: () => void;
  onClose: () => void;
};

/** 곡이 끝난 뒤의 결과. 연주회 프로그램북의 속지처럼, 레인(악보) 판 안에만 띄운다. */
export function Result({ board, over, onRetry, onClose }: Props) {
  const grade = gradeOf(board.score);
  return (
    <section className="result-screen" role="dialog" aria-label="연주 결과">
      <div className="result-page">
        <p className={over ? "result-eyebrow over" : "result-eyebrow"}>{over ? "Game Over" : "Programme · Canon in D"}</p>
        <div className="result-medal" data-grade={grade} aria-label={`${grade}등급`}>
          <span>{grade}</span>
        </div>
        <p className="result-score">{board.score.toLocaleString()}</p>
        <p className="result-meta">
          정확도 {(board.score / 1000).toFixed(1)}% · 최대 콤보 {board.maxCombo}
        </p>
        <table className="result-counts">
          <tbody>
            {ROWS.map(([id, label]) => (
              <tr key={id} data-judgment={id}>
                <th scope="row">{label}</th>
                <td aria-hidden="true" />
                <td>{board.counts[id]}</td>
              </tr>
            ))}
            <tr data-judgment="EXTRA">
              <th scope="row">Extra</th>
              <td aria-hidden="true" />
              <td>{board.extraHits}</td>
            </tr>
          </tbody>
        </table>
        <div className="result-actions">
          <button className="primary" onClick={onRetry}>
            다시 연주 (Space)
          </button>
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </section>
  );
}
