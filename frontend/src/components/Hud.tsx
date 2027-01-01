import { type Mood, MOOD_LABEL } from "../game/scene/rig/gaze";
import type { Status } from "../game/usePerformance";
import "./Hud.css";

type Props = {
  score: number;
  combo: number;
  gauge: number;
  mood: Mood;
  /** 곡 진행률 0~100 */
  progress: number;
  status: Status;
  onPause: () => void;
  onResume: () => void;
};

/** 공연 중 상단 표시. 배치는 기획서 8.3을 따른다: 왼쪽 점수, 가운데 인내심, 오른쪽 진행률과 일시정지. */
export function Hud({ score, combo, gauge, mood, progress, status, onPause, onResume }: Props) {
  // 남아 있으면 0으로 보이지 않게 한다
  const shown = gauge > 0 ? Math.max(1, Math.round(gauge)) : 0;
  const paused = status === "paused";
  return (
    <div className="hud">
      <section className="hud-box hud-score">
        <span>점수</span>
        <b>{score.toLocaleString()}</b>
        <span className="hud-combo">
          콤보 <strong>{combo}</strong>
        </span>
      </section>

      <section className="hud-box hud-patience" data-mood={mood}>
        <header>
          <span>단원 인내심</span>
          <span className="hud-mood">{MOOD_LABEL[mood]}</span>
          <b>{shown}</b>
        </header>
        <div className="hud-bar" role="meter" aria-label="단원 인내심" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown}>
          <i style={{ width: `${gauge}%` }} />
        </div>
      </section>

      <section className="hud-box hud-progress">
        <header>
          <span>곡 진행</span>
          <b>{progress}%</b>
        </header>
        <div className="hud-bar" role="progressbar" aria-label="곡 진행률" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <i style={{ width: `${progress}%` }} />
        </div>
        <button
          disabled={status !== "playing" && !paused}
          onClick={(e) => {
            // 초점이 남으면 다음 Space가 이 버튼을 다시 누른다
            e.currentTarget.blur();
            if (paused) onResume();
            else onPause();
          }}
        >
          {paused ? "계속하기" : "일시정지"} <kbd>ESC</kbd>
        </button>
      </section>
    </div>
  );
}
