import { useEffect, useRef, useState } from "react";
import { BPM, TEMPO } from "../game/score/canonInC";
import { type Direction, directionAt } from "../game/score/directions";
import "./Directions.css";

/** 악보 글꼴(Bravura)의 셈여림 기호 */
const GLYPHS: Record<string, string> = { ppp: "\uE52A", pp: "\uE52B", p: "\uE520", mp: "\uE52C", mf: "\uE52D", f: "\uE522" };
const MEANING: Record<string, string> = { ppp: "더없이 여리게", pp: "아주 여리게", p: "여리게", mf: "조금 세게" };
const HAIRPIN = {
  cresc: { word: "cresc.", meaning: "점점 세게", path: "M118 2 L2 11 L118 20" },
  dim: { word: "dim.", meaning: "점점 여리게", path: "M2 2 L118 11 L2 20" },
};

/** 레인 판 왼쪽 위에 적는 빠르기말·셈여림·헤어핀. 노트가 지나는 자리는 가리지 않고, 판정에도 영향이 없다. */
export function Directions({ time }: { time: () => number | null }) {
  const [now, setNow] = useState<Direction>(() => directionAt(time()));
  const fill = useRef<SVGRectElement>(null);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const next = directionAt(time());
      // 헤어핀이 자라는 것은 프레임마다 다시 그리지 않고 가린 폭만 바꾼다
      fill.current?.setAttribute("width", String(120 * (next.hairpin?.progress ?? 0)));
      setNow((prev) => (prev.dynamic === next.dynamic && prev.hairpin?.type === next.hairpin?.type ? prev : next));
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [time]);

  const hairpin = now.hairpin && HAIRPIN[now.hairpin.type];
  return (
    <div className="directions" aria-label="연주 지시">
      <p className="tempo">
        <b>{TEMPO}</b> ♩ = {BPM}
      </p>
      <p className="expression">
        {/* key가 바뀌면 새 지시가 서서히 나타난다 */}
        <b key={`mark-${now.dynamic}`} className="dynamic" aria-label={now.dynamic}>
          {GLYPHS[now.dynamic]}
        </b>
        {hairpin ? (
          <span key={hairpin.word} className="hairpin">
            <i>{hairpin.word}</i>
            <svg viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true">
              <clipPath id="hairpin-done">
                <rect ref={fill} x="0" y="0" width="0" height="22" />
              </clipPath>
              <path d={hairpin.path} className="rest" />
              <path d={hairpin.path} className="done" clipPath="url(#hairpin-done)" />
            </svg>
            {hairpin.meaning}
          </span>
        ) : (
          <span key={`meaning-${now.dynamic}`}>{MEANING[now.dynamic]}</span>
        )}
      </p>
    </div>
  );
}
