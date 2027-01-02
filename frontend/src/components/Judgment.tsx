import { useLayoutEffect, useRef, useState } from "react";
import { COUNT_IN } from "../game/score/backing";
import type { KeyNote } from "../game/score/keys";
import { BAND_LINE, laneRect } from "../game/score/lanes";
import type { Board } from "../game/usePerformance";
import { FOOT } from "./FallingNotes";
import "./Judgment.css";

const WORDS = { PERFECT: "Perfect", GREAT: "Great", GOOD: "Good", WRONG: "Wrong", MISS: "Miss", EXTRA: "Miss" };

type Spot = { x: number; y: number };

/** 이펙트가 번질 자리를 판(.sheet) 기준 좌표로 찾는다. 레인 화면은 누른 키의 판정선, 악보 화면은 판정한 음표. 없으면 null */
function spotOf(panel: Element, { note, pressed }: NonNullable<Board["last"]>, keys: KeyNote[]): Spot | null {
  const origin = panel.getBoundingClientRect();
  const lanes = panel.querySelector<HTMLCanvasElement>("canvas.falling");
  const band = panel.querySelector("canvas.band-notes");
  if (band) {
    if (!pressed) return null;
    const box = band.getBoundingClientRect();
    return { x: box.left - origin.left + BAND_LINE, y: box.top - origin.top + box.height / 2 };
  }
  if (lanes) {
    // 놓친 음표처럼 누른 키가 없으면 번지지 않는다
    if (!pressed) return null;
    const box = lanes.getBoundingClientRect();
    const lane = laneRect(pressed, box.width, keys);
    return { x: box.left - origin.left + lane.x + lane.width / 2, y: box.bottom - origin.top - FOOT };
  }
  if (!note) return null;
  const glyph = panel.querySelector(`[data-note="${note.noteId}"]`);
  const head = (glyph?.querySelector(".vf-notehead") ?? glyph)?.getBoundingClientRect();
  if (!head?.width) return null;
  return { x: head.left - origin.left + head.width / 2, y: head.top - origin.top + head.height / 2 };
}

/** 떨어지는 노트 화면에서 판정 글자를 적는 자리: 레인 한가운데. 악보 화면이면 null */
function laneCenter(panel: Element): Spot | null {
  // 가로 레인은 음표를 가리지 않게 판정선 위, 띠 바깥에 적는다
  const band = panel.querySelector("canvas.band-notes");
  if (band) {
    const box = band.getBoundingClientRect();
    const at = panel.getBoundingClientRect();
    return { x: box.left - at.left + BAND_LINE, y: box.top - at.top - 44 };
  }
  const lanes = panel.querySelector("canvas.falling");
  if (!lanes) return null;
  const origin = panel.getBoundingClientRect();
  const box = lanes.getBoundingClientRect();
  return { x: box.left - origin.left + box.width / 2, y: box.top - origin.top + (box.height - FOOT) / 2 };
}

type Props = {
  /** 쉬는 마디에서 세는 수. 세는 중이 아니면 null */
  countdown: number | null;
  last: Board["last"];
  /** 지금 악기의 키 */
  keys: KeyNote[];
};

/** 박 세기와 판정 표시. 음표에 잉크가 번지고, 판정 글자는 레인 한가운데(악보 화면에서는 친 음표 위)에 적는다. */
export function Judgment({ countdown, last, keys }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);

  const [center, setCenter] = useState<Spot | null>(null);

  useLayoutEffect(() => {
    const panel = layer.current?.parentElement;
    setSpot(panel && last ? spotOf(panel, last, keys) : null);
    setCenter(panel ? laneCenter(panel) : null);
  }, [last, keys]);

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
          <b style={center ? { left: center.x, top: center.y } : spot ? { left: spot.x, top: spot.y - 44 } : undefined}>{WORDS[last.judgment]}</b>
        </div>
      )}
    </div>
  );
}
