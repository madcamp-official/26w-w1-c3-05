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

/** 레인 옆에 띄우는 빠르기말·셈여림·헤어핀. 노트를 가리지 않고, 판정에도 영향이 없다. */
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
    <aside className="directions" aria-label="연주 지시">
      <p className="tempo">
        <b>{TEMPO}</b> ♩ = {BPM}
      </p>
      {/* key가 바뀌면 새 지시가 번지며 나타난다 */}
      <p key={now.dynamic} className="dynamic">
        <b aria-label={now.dynamic}>{GLYPHS[now.dynamic]}</b>
        <span>{MEANING[now.dynamic]}</span>
      </p>
      {hairpin && (
        <div key={hairpin.word} className="hairpin">
          <svg viewBox="0 0 120 22" aria-hidden="true">
            <clipPath id="hairpin-done">
              <rect ref={fill} x="0" y="0" width="0" height="22" />
            </clipPath>
            <path d={hairpin.path} className="rest" />
            <path d={hairpin.path} className="done" clipPath="url(#hairpin-done)" />
          </svg>
          <p>
            <b>{hairpin.word}</b>
            <span>{hairpin.meaning}</span>
          </p>
        </div>
      )}
    </aside>
  );
}
