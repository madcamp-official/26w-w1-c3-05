import { useLayoutEffect, useRef, useState } from "react";
import { COUNT_IN } from "../game/score/backing";
import { laneRect } from "../game/score/lanes";
import type { NoteKey } from "../game/score/types";
import type { Board } from "../game/usePerformance";
import { FOOT } from "./FallingNotes";
import "./Judgment.css";

const WORDS = { PERFECT: "Perfect", GREAT: "Great", GOOD: "Good", WRONG: "Wrong", MISS: "Miss", EXTRA: "박자 밖" };

type Spot = { x: number; y: number };

/** 판정한 음표가 화면에 있는 자리를 판(.sheet) 기준 좌표로 찾는다. 안 보이면 null */
function spotOf(panel: Element, note: { noteId: number; key: string }): Spot | null {
  const origin = panel.getBoundingClientRect();
  const lanes = panel.querySelector<HTMLCanvasElement>("canvas.falling");
  if (lanes) {
    const box = lanes.getBoundingClientRect();
    const lane = laneRect(note.key as NoteKey, box.width);
    return { x: box.left - origin.left + lane.x + lane.width / 2, y: box.bottom - origin.top - FOOT };
  }
  const glyph = panel.querySelector(`[data-note="${note.noteId}"]`);
  const head = (glyph?.querySelector(".vf-notehead") ?? glyph)?.getBoundingClientRect();
  if (!head?.width) return null;
  return { x: head.left - origin.left + head.width / 2, y: head.top - origin.top + head.height / 2 };
}

type Props = {
  /** 쉬는 마디에서 세는 수. 세는 중이 아니면 null */
  countdown: number | null;
  last: Board["last"];
};

/** 박 세기와 판정 표시. 판정은 친 음표 위에 악상 기호처럼 적고, 음표에 잉크가 번진다. */
export function Judgment({ countdown, last }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);

  useLayoutEffect(() => {
    const panel = layer.current?.parentElement;
    setSpot(panel && last?.note ? spotOf(panel, last.note) : null);
  }, [last]);

  return (
    <div ref={layer} className="marks" aria-live="polite">
      {countdown !== null && (
        <div className="count">
          <p>곧 연주를 시작합니다</p>
          {/* 지나간 수와 남은 수를 함께 보여 줘서 몇 박 남았는지 한눈에 보인다 */}
          <ol aria-label={`${countdown}`}>
            {Array.from({ length: COUNT_IN }, (_, i) => COUNT_IN - i).map((n) => (
              <li key={n} className={n > countdown ? "done" : n === countdown ? "now" : ""}>
                {n}
              </li>
            ))}
          </ol>
        </div>
      )}
      {last && (
        <div key={last.id} className="mark" data-judgment={last.judgment}>
          {spot && <i style={{ left: spot.x, top: spot.y }} />}
          <b style={spot ? { left: spot.x, top: spot.y - 44 } : undefined}>{WORDS[last.judgment]}</b>
        </div>
      )}
    </div>
  );
}
