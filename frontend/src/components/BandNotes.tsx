import { useEffect, useRef } from "react";
import { BAR_COUNT, BEAT, type ChartNote } from "../game/score/canonInC";
import type { KeyNote } from "../game/score/keys";
import { APPROACH, BAND_LINE, noteX } from "../game/score/lanes";
import type { Mark } from "./ScoreSheet";

const GOLD = "#d9b25a";
const SILVER = "#eef1f7";
const NAVY = "#131c3f";
const FAIL = "#ff5a6e";
const HEAD = 26;
/** 친 뒤 키 표시가 빛나는 시간(초) */
const FLASH = 0.12;

/**
 * 큰북(갈색 테 두른 금색 북면)과 심벌(가운데 꼭지가 있는 은색 원반). 색을 못 가려도 무늬로 구분된다.
 * 둘을 함께 치는 자리는 왼쪽 반이 북, 오른쪽 반이 심벌이다.
 */
function drawHead(ctx: CanvasRenderingContext2D, x: number, y: number, drum: boolean, cymbal: boolean, failed: boolean) {
  const r = drum && cymbal ? HEAD + 7 : HEAD;
  const half = (from: number, to: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, r, from, to);
    ctx.fillStyle = failed ? FAIL : color;
    ctx.fill();
  };
  if (drum) half(Math.PI / 2, cymbal ? Math.PI * 1.5 : Math.PI * 2.5, GOLD);
  if (cymbal) half(drum ? -Math.PI / 2 : 0, drum ? Math.PI / 2 : Math.PI * 2, SILVER);
  ctx.lineWidth = 3;
  ctx.strokeStyle = drum && !cymbal ? "#7a4a1e" : "#8b93ab";
  ctx.beginPath();
  ctx.arc(x, y, r - 4, 0, Math.PI * 2);
  ctx.stroke();
  if (cymbal && !drum) {
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r - 10, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = NAVY;
  ctx.font = `700 ${drum && cymbal ? 15 : 18}px 'Gowun Batang', serif`;
  ctx.fillText(drum && cymbal ? "쿵챙" : drum ? "쿵" : "챙", x, y + 1);
}

type Props = {
  /** 큰북, 심벌 순서 */
  keys: KeyNote[];
  chart: ChartNote[];
  /** 지금 악보 시각(초). 연주 중이 아니면 null */
  time: () => number | null;
  markOf: (noteId: number, time: number | null) => Mark;
  /** 연주 중이 아닐 때 미리 보여 줄 시작 지점(초) */
  preview: number;
  /** 키마다 방금 쳤는지. 두 키를 함께 쳐도 둘 다 빛난다 */
  struck: (seconds: number) => boolean[];
};

/** 타악기의 가로 레인. 음표가 오른쪽에서 와서 왼쪽 판정선에 닿을 때 친다. */
export function BandNotes(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const { keys, chart, time, markOf, preview, struck } = latest.current;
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
      const middle = height / 2;
      const now = time();
      // 시작 전에는 첫 음표가 판정선 조금 뒤에 보이게 세워 둔다
      const t = now ?? preview - APPROACH * 0.4;
      const x = (start: number) => noteX(start, t, width);

      ctx.fillStyle = "rgb(255 255 255 / 0.06)";
      ctx.fillRect(BAND_LINE - HEAD - 12, middle - 40, width, 80);
      // 마디선. 박을 세기 쉽게 한다
      ctx.fillStyle = "rgb(201 162 78 / 0.4)";
      for (let bar = 0; bar <= BAR_COUNT; bar++) {
        const at = x(bar * 4 * BEAT);
        if (at > BAND_LINE - HEAD && at < width) ctx.fillRect(at, middle - 40, 1, 80);
      }

      const lit = struck(FLASH);
      keys.forEach((k, i) => {
        const top = middle - 40 + i * 42;
        const color = i === 0 ? GOLD : SILVER;
        ctx.fillStyle = lit[i] ? color : "rgb(201 162 78 / 0.18)";
        ctx.fillRect(8, top, 54, 38);
        ctx.fillStyle = lit[i] ? NAVY : color;
        ctx.font = "700 22px 'Cormorant Garamond', serif";
        ctx.fillText(k.key, 24, top + 20);
        ctx.font = "13px 'Gowun Batang', serif";
        ctx.fillText(k.name, 45, top + 21);
      });

      // 판정 자리
      ctx.strokeStyle = lit.some(Boolean) ? "#f5dc93" : "#c9a24e";
      ctx.lineWidth = lit.some(Boolean) ? 6 : 2;
      ctx.beginPath();
      ctx.arc(BAND_LINE, middle, HEAD + 5, 0, Math.PI * 2);
      ctx.stroke();

      // 같은 시각의 음표는 한 번에 그린다. 뒤의 음표가 앞의 음표를 덮지 않게 먼 것부터 그린다
      const heads = new Map<number, { drum: boolean; cymbal: boolean; failed: boolean }>();
      for (const note of chart) {
        if (!note.key || note.startTime < preview) continue;
        if (x(note.startTime) > width + HEAD) break;
        const mark = markOf(note.noteId, now);
        // 맞힌 음표는 사라지고, 놓친 음표는 붉게 판정선을 지나 왼쪽으로 빠진다
        if (mark === "hit" || x(note.startTime) < BAND_LINE - HEAD * 2) continue;
        const head = heads.get(note.startTime) ?? { drum: false, cymbal: false, failed: false };
        if (note.key === keys[0].key) head.drum = true;
        else head.cymbal = true;
        head.failed ||= mark === "fail";
        heads.set(note.startTime, head);
      }
      for (const [start, { drum, cymbal, failed }] of [...heads].reverse()) drawHead(ctx, x(start), middle, drum, cymbal, failed);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvas} className="band-notes" role="img" aria-label="오른쪽에서 오는 노트" />;
}
