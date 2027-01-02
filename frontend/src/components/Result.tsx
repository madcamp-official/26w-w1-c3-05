import { FEATS, type Feat, gradeOf } from "../game/judgment/rules";
import type { Board } from "../game/usePerformance";
import type { SaveState } from "../game/useSaveResult";
import "./Result.css";

const ROWS = [
  ["PERFECT", "Perfect"],
  ["GREAT", "Great"],
  ["GOOD", "Good"],
  ["WRONG", "Wrong"],
  ["MISS", "Miss"],
] as const;

/** 이음줄이 묶는 음들의 세로 자리 */
const PHRASE = [44, 40, 36, 40, 32, 36, 44, 40, 36, 32, 40, 36];

/** MAX COMBO·PERFECT PLAY 표시. 한 프레이즈를 이음줄로 묶고, PERFECT PLAY는 금빛에 늘임표를 붙인다. */
function Phrase({ feat }: { feat: Feat }) {
  return (
    <svg className="result-phrase" data-feat={feat} viewBox="0 0 330 66" role="img" aria-label={FEATS[feat].name}>
      <text x="165" y="13" textAnchor="middle">
        {FEATS[feat].name}
      </text>
      {[28, 32, 36, 40, 44].map((y) => (
        <path key={y} className="staff" d={`M12 ${y}H318`} />
      ))}
      <path className="bar" d="M313 28V44M318 28V44" />
      {PHRASE.map((y, i) => {
        const x = 38 + i * 24;
        return (
          <g key={i}>
            <ellipse cx={x} cy={y} rx="4.6" ry="3.5" transform={`rotate(-20 ${x} ${y})`} />
            <path className="stem" d={`M${x + 4.2} ${y}v-17`} />
          </g>
        );
      })}
      <path className="slur" d="M38 50Q170 68 302 44Q170 63 38 50z" />
      {feat === "perfect" && (
        <>
          <path d="M296 22a11 11 0 0 1 22 0c-3-8-19-8-22 0z" />
          <circle cx="307" cy="20" r="2.2" />
        </>
      )}
    </svg>
  );
}

function SaveNote({ save }: { save: SaveState }) {
  if (save.step === "saving") return <p className="result-save" role="status">기록을 저장하는 중…</p>;
  if (save.step === "failed") {
    return (
      <p className="result-save failed" role="alert">
        기록을 저장하지 못했어요. {save.message} {save.retry && <button onClick={save.retry}>다시 저장</button>}
      </p>
    );
  }
  const { record, is_new_instrument_best } = save.saved;
  return (
    <p className="result-save" role="status">
      {record.result === "GAME_OVER" ? "기록을 저장했어요. 랭킹에는 끝까지 마친 연주만 올라가요." : is_new_instrument_best ? "최고 기록! 랭킹에 올렸어요." : "기록을 저장했어요. 랭킹에는 내 최고 기록이 남아 있어요."}
    </p>
  );
}

type Props = {
  board: Board;
  /** 인내심이 바닥나서 끝났는지 */
  over: boolean;
  /** 회원 기록의 저장 상태. 저장하지 않는 판이면 없다 */
  save?: SaveState | null;
  onRetry: () => void;
  onClose: () => void;
  /** 게스트가 곡을 마쳤을 때만 있다. 랭킹 등록 안내를 연다 */
  onRank?: () => void;
};

/** 곡이 끝난 뒤의 결과. 연주회 프로그램북의 속지처럼, 레인(악보) 판 안에만 띄운다. */
export function Result({ board, over, save, onRetry, onClose, onRank }: Props) {
  const grade = gradeOf(board.score);
  return (
    <section className="result-screen" role="dialog" aria-label="연주 결과">
      <div className={board.feat && !over ? "result-page feat" : "result-page"}>
        <p className={over ? "result-eyebrow over" : "result-eyebrow"}>{over ? "Game Over" : "Programme · Canon in D"}</p>
        <div className="result-medal" data-grade={grade} aria-label={`${grade}등급`}>
          <span>{grade}</span>
        </div>
        <p className="result-score">{board.score.toLocaleString()}</p>
        {board.feat && !over && <Phrase feat={board.feat} />}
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
        {save && <SaveNote save={save} />}
        <div className="result-actions">
          <button className="primary" onClick={onRetry}>
            다시 연주 (Space)
          </button>
          {onRank && <button onClick={onRank}>랭킹 등록</button>}
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </section>
  );
}
