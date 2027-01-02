import { useEffect, useRef } from "react";
import type { ChartNote } from "../game/score/canonInC";
import { KEY_NOTES } from "../game/score/keys";
import { APPROACH, laneRect, noteY } from "../game/score/lanes";
import type { Mark } from "./ScoreSheet";

const HEAD = 24;
export const FOOT = 40;
const HANDS = { left: "#d9b25a", right: "#f1ead8" };
const handOf = (index: number) => (index < 4 ? HANDS.left : HANDS.right);

type Props = {
  /** 난이도에 따라 고른 악보 */
  chart: ChartNote[];
  /** 지금 악보 시각(초). 연주 중이 아니면 null */
  time: () => number | null;
  markOf: (noteId: number, time: number | null) => Mark;
  /** 연주 중이 아닐 때 미리 보여 줄 시작 지점(초) */
  preview: number;
  /** 지금 누르고 있는 키 */
  pressed: string | null;
};

/** 난이도에 맞는 악보의 음표를 7개 레인으로 내려보낸다. 프레임마다 React를 다시 그리지 않고 캔버스에 그린다. */
export function FallingNotes({ chart, time, markOf, preview, pressed }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ chart, time, markOf, preview, pressed });
  latest.current = { chart, time, markOf, preview, pressed };

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const { chart, time, markOf, preview, pressed } = latest.current;
      const width = el.clientWidth;
      const height = el.clientHeight;
      const ratio = window.devicePixelRatio || 1;
      if (el.width !== Math.round(width * ratio) || el.height !== Math.round(height * ratio)) {
        el.width = Math.round(width * ratio);
        el.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const line = height - FOOT;
      KEY_NOTES.forEach((k, i) => {
        const lane = laneRect(k.key, width);
        const on = pressed === k.key;
        ctx.fillStyle = on ? "rgb(245 220 147 / 0.24)" : "rgb(255 255 255 / 0.05)";
        ctx.fillRect(lane.x + 1, 0, lane.width - 2, line);
        ctx.fillStyle = on ? handOf(i) : "rgb(201 162 78 / 0.18)";
        ctx.fillRect(lane.x + 2, line + 4, lane.width - 4, FOOT - 6);
        ctx.fillStyle = on ? "#131c3f" : "#f1e2b8";
        ctx.font = "700 19px 'Cormorant Garamond', serif";
        ctx.fillText(k.key, lane.x + lane.width / 2, line + 16);
        ctx.font = "12px 'Gowun Batang', serif";
        ctx.fillText(k.name, lane.x + lane.width / 2, line + 30);
      });
      ctx.fillStyle = "#c9a24e";
      ctx.fillRect(0, line - 1, width, 2);

      const now = time();
      // 시작 전에는 첫 노트가 판정선 조금 위에 보이게 세워 둔다
      const t = now ?? preview - APPROACH * 0.6;
      for (const note of chart) {
        if (!note.key || note.startTime < preview) continue;
        if (note.startTime > t + APPROACH) break;
        const mark = markOf(note.noteId, now);
        // 맞힌 노트는 사라지고, 놓친 노트는 붉게 판정선 아래로 지나간다
        if (mark === "hit") continue;
        const y = noteY(note.startTime, t, line);
        if (y > line + HEAD) continue;
        const index = KEY_NOTES.findIndex((k) => k.key === note.key);
        const lane = laneRect(note.key, width);
        ctx.fillStyle = mark === "fail" ? "#a3213a" : handOf(index);
        ctx.beginPath();
        ctx.roundRect(lane.x + 3, y - HEAD / 2, lane.width - 6, HEAD / 2 + 4, 4);
        ctx.fill();
        ctx.fillStyle = mark === "fail" ? "#fdfcf9" : "#131c3f";
        ctx.font = "700 12px 'Gowun Batang', serif";
        ctx.fillText(KEY_NOTES[index].name, lane.x + lane.width / 2, y - 3);
      }
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvas} className="falling" role="img" aria-label="떨어지는 노트" />;
}
