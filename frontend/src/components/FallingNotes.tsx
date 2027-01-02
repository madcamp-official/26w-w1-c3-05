import { useEffect, useRef } from "react";
import type { ChartNote } from "../game/score/canonInC";
import type { KeyNote } from "../game/score/keys";
import { APPROACH, laneRect, noteY } from "../game/score/lanes";
import type { Mark } from "./ScoreSheet";

const HEAD = 24;
export const FOOT = 40;
const GOLD = "#d9b25a";
const WHITE = "#fbfaf6";
const NAVY = "#131c3f";

/** 왼손(F까지)은 금색, 오른손(J부터)은 흰색 */
const colorOf = (key: string) => ("ASDF".includes(key) ? GOLD : WHITE);

/** 악보 모양의 음표 하나. 머리 가운데가 (x, y)이고, 그 안에 계이름을 적는다 */
function drawNote(ctx: CanvasRenderingContext2D, x: number, y: number, value: ChartNote["value"], name: string, hand: string, failed: boolean, roll = false) {
  const color = failed ? "#ff5a6e" : hand;
  const hollow = value === "h" || value === "w";
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineWidth = 2.5;
  if (value !== "w") {
    const stem = x + 11.5;
    ctx.beginPath();
    ctx.moveTo(stem, y - 3);
    ctx.lineTo(stem, y - 36);
    ctx.stroke();
    const flags = value === "16" ? 2 : value === "8" ? 1 : 0;
    for (let i = 0; i < flags; i++) {
      const top = y - 36 + i * 8;
      ctx.beginPath();
      ctx.moveTo(stem, top);
      ctx.bezierCurveTo(stem + 1, top + 7, stem + 12, top + 8, stem + 8, top + 20);
      ctx.bezierCurveTo(stem + 8, top + 13, stem + 3, top + 10, stem, top + 8);
      ctx.fill();
    }
  }
  // 롤은 악보처럼 기둥(온음표는 머리 위)에 빗금 세 줄을 긋는다
  for (let i = 0; roll && i < 3; i++) {
    const at = value === "w" ? { x, y: y - 17 - i * 6 } : { x: x + 11.5, y: y - 16 - i * 7 };
    ctx.beginPath();
    ctx.moveTo(at.x - 7, at.y + 2.5);
    ctx.lineTo(at.x + 7, at.y - 2.5);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(x, y, 13, 10, -0.3, 0, Math.PI * 2);
  ctx.fill();
  if (hollow) {
    ctx.beginPath();
    ctx.ellipse(x, y, 9.5, 7, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = NAVY;
    ctx.fill();
  }
  ctx.fillStyle = hollow ? color : NAVY;
  ctx.font = "700 11px 'Gowun Batang', serif";
  ctx.fillText(name, x, y + 0.5);
}

type Props = {
  /** 지금 악기의 키. 왼쪽 레인부터 */
  keys: KeyNote[];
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

/** 난이도에 맞는 악보의 음표를 키마다 하나인 레인으로 내려보낸다. 프레임마다 React를 다시 그리지 않고 캔버스에 그린다. */
export function FallingNotes({ keys, chart, time, markOf, preview, pressed }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ keys, chart, time, markOf, preview, pressed });
  latest.current = { keys, chart, time, markOf, preview, pressed };

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const { keys, chart, time, markOf, preview, pressed } = latest.current;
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
      keys.forEach((k) => {
        const lane = laneRect(k.key, width, keys);
        const on = pressed === k.key;
        ctx.fillStyle = on ? "rgb(245 220 147 / 0.24)" : "rgb(255 255 255 / 0.05)";
        ctx.fillRect(lane.x + 1, 0, lane.width - 2, line);
        ctx.fillStyle = on ? colorOf(k.key) : "rgb(201 162 78 / 0.18)";
        ctx.fillRect(lane.x + 2, line + 4, lane.width - 4, FOOT - 6);
        ctx.fillStyle = on ? NAVY : colorOf(k.key);
        ctx.font = "700 19px 'Cormorant Garamond', serif";
        ctx.fillText(k.key, lane.x + lane.width / 2, line + 16);
        ctx.font = "12px 'Gowun Batang', serif";
        ctx.fillText(k.name, lane.x + lane.width / 2, line + 30);
        // 높은 도는 계이름 옆에 점을 찍어 낮은 도와 구분한다
        if (k.key === ";") ctx.fillText("˙", lane.x + lane.width / 2 + 9, line + 28);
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
        const key = keys.find((k) => k.key === note.key);
        // 악기를 바꾼 직후 한 프레임은 키와 악보가 어긋날 수 있다
        if (!key) continue;
        const lane = laneRect(key.key, width, keys);
        drawNote(ctx, lane.x + lane.width / 2 - 2, y, note.value, key.name, colorOf(key.key), mark === "fail", note.roll !== undefined);
      }
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvas} className="falling" role="img" aria-label="떨어지는 노트" />;
}
