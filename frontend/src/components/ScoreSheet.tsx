import { useEffect, useRef, useState } from "react";
import { Articulation, Barline, Beam, Formatter, Modifier, Renderer, Stave, StaveNote, Voice } from "vexflow/bravura";
import { BAR, BPM, type ChartNote, LINES } from "../game/score/canon";

export type Mark = "hit" | "fail" | null;

const WIDTH = 900;
const HEIGHT = 132;
const SVG_NS = "http://www.w3.org/2000/svg";

type Drawn = {
  root: HTMLDivElement;
  /** 판정선이 이 줄에 들어오는 시각 */
  start: number;
  /** 시각과 가로 위치의 짝. 판정선은 이 사이를 일정한 속도로 움직인다 */
  anchors: { t: number; x: number }[];
  cursor: SVGLineElement;
};

const toStaveNote = (n: ChartNote) => new StaveNote({ keys: [`${n.pitch.slice(0, -1).toLowerCase()}/${n.pitch.slice(-1)}`], duration: n.value, autoStem: true });

/** 8분음표만 있는 마디는 두 박씩, 나머지는 한 박씩 잇는다. 원본 악보와 같다. */
function beamGroups(notes: ChartNote[], drawn: StaveNote[]) {
  const span = notes.every((n) => n.value === "8") ? 2 : 1;
  const groups = new Map<number, StaveNote[]>();
  notes.forEach((n, i) => {
    if (n.value !== "8") return;
    const key = Math.floor(n.beat / span);
    groups.set(key, [...(groups.get(key) ?? []), drawn[i]]);
  });
  return [...groups.values()].filter((g) => g.length > 1);
}

function svgElement<K extends keyof SVGElementTagNameMap>(svg: SVGSVGElement, tag: K, attrs: Record<string, string | number>) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  svg.appendChild(el);
  return el;
}

function drawLine(root: HTMLDivElement, chart: ChartNote[], [first, last]: [number, number], glyphs: (SVGElement | undefined)[]): Drawn {
  const renderer = new Renderer(root, Renderer.Backends.SVG);
  renderer.resize(WIDTH, HEIGHT);
  const ctx = renderer.getContext();
  const svg = root.querySelector("svg")!;
  svg.setAttribute("viewBox", `0 0 ${WIDTH} ${HEIGHT}`);
  svg.style.width = "100%";
  svg.style.height = "auto";
  // VexFlow가 그릇에도 고정 크기를 넣는다. 화면 폭에 맞춰 줄어들게 푼다
  root.style.width = "100%";
  root.style.height = "auto";

  const bars = Array.from({ length: last - first + 1 }, (_, i) => chart.filter((n) => n.measure === first + i));
  // 음이 많은 마디를 넓게 잡되, 쉬는 마디와 긴 음 마디가 너무 좁아지지 않게 한다
  const weights = bars.map((b) => Math.max(b.length, 5));
  // 줄 머리의 음자리표와 조표(첫 줄은 박자표까지) 자리
  const head = first === 1 ? 84 : 62;
  const unit = (WIDTH - 16 - head) / weights.reduce((a, b) => a + b, 0);

  const notesByBar: StaveNote[][] = [];
  const stavesByBar: Stave[] = [];
  const anchors: Drawn["anchors"] = [];
  let x = 8;
  bars.forEach((bar, i) => {
    const measure = first + i;
    const width = weights[i] * unit + (i === 0 ? head : 0);
    const stave = new Stave(x, 0, width);
    x += width;
    stave.setBegBarType(Barline.type.NONE);
    if (i === 0) stave.addClef("treble").addKeySignature("D");
    if (measure === 1) stave.addTimeSignature("4/4");
    if (measure === LINES[LINES.length - 1][1]) stave.setEndBarType(Barline.type.END);
    stave.setContext(ctx).draw();
    stavesByBar.push(stave);

    if (!bar.length) {
      const rest = new StaveNote({ keys: ["d/5"], duration: "wr", alignCenter: true });
      const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables([rest]);
      new Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX());
      voice.draw(ctx, stave);
      anchors.push({ t: (measure - 1) * BAR, x: stave.getNoteStartX() });
      notesByBar.push([]);
      return;
    }
    const notes = bar.map(toStaveNote);
    if (bar[0].value === "w") notes[0].addModifier(new Articulation("a@a").setPosition(Modifier.Position.ABOVE));
    const beams = beamGroups(bar, notes).map((g) => new Beam(g, true));
    const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables(notes);
    new Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX() - 12);
    voice.draw(ctx, stave);
    beams.forEach((b) => b.setContext(ctx).draw());
    notesByBar.push(notes);
  });

  const bottom = stavesByBar[0].getYForLine(4);
  bars.forEach((bar, i) =>
    bar.forEach((n, k) => {
      const note = notesByBar[i][k];
      const center = note.getAbsoluteX() + 6;
      glyphs[n.noteId] = note.getSVGElement();
      anchors.push({ t: n.startTime, x: center });
      svgElement(svg, "text", { x: center, y: bottom + 46, class: "hint", "text-anchor": "middle" }).textContent = n.key;
    }),
  );
  if (first === 1) svgElement(svg, "text", { x: 46, y: 22, class: "tempo" }).textContent = `♩ = ${BPM}`;
  else svgElement(svg, "text", { x: 8, y: 30, class: "measure-no" }).textContent = String(first);

  anchors.push({ t: last * BAR, x: x - 6 });
  const cursor = svgElement(svg, "line", { y1: 22, y2: bottom + 30, class: "cursor" });
  return { root, start: anchors[0].t, anchors, cursor };
}

const xAt = (anchors: Drawn["anchors"], t: number) => {
  let i = 0;
  while (i < anchors.length - 2 && anchors[i + 1].t <= t) i++;
  const a = anchors[i];
  const b = anchors[i + 1];
  return a.x + (b.x - a.x) * Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
};

type Props = {
  /** 난이도에 맞는 악보 */
  chart: ChartNote[];
  /** 지금 악보 시각(초). 연주 중이 아니면 null */
  time: () => number | null;
  markOf: (noteId: number, time: number | null) => Mark;
  hints: boolean;
};

/** 두 줄 악보. 지금 줄과 다음 줄을 보여주고 판정선이 따라간다. 프레임마다 React를 다시 그리지 않는다. */
export function ScoreSheet({ chart, time, markOf, hints }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ time, markOf });
  latest.current = { time, markOf };
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current!;
    let frame = 0;
    let gone = false;
    // 음표 글꼴이 준비되기 전에 그리면 위치가 어긋난다
    void Promise.all([document.fonts.load('30px "Bravura"'), document.fonts.load('12px "Academico"')])
      .then(() => {
        if (gone) return;
        el.replaceChildren();
        const glyphs: (SVGElement | undefined)[] = [];
        const lines = LINES.map((range) => {
          const root = el.appendChild(document.createElement("div"));
          return drawLine(root, chart, range, glyphs);
        });
        const marks: Mark[] = chart.map(() => null);
        const tick = () => {
          const t = latest.current.time();
          let current = 0;
          if (t !== null) while (current < lines.length - 1 && lines[current + 1].start <= t) current++;
          const top = Math.min(current, lines.length - 2);
          lines.forEach((line, i) => {
            line.root.style.display = i === top || i === top + 1 ? "" : "none";
            line.cursor.style.display = i === current && t !== null && t >= line.start ? "" : "none";
          });
          if (t !== null && t >= lines[current].start) {
            const x = xAt(lines[current].anchors, t);
            lines[current].cursor.setAttribute("x1", String(x));
            lines[current].cursor.setAttribute("x2", String(x));
          }
          for (let i = 0; i < chart.length; i++) {
            const mark = latest.current.markOf(i, t);
            if (mark === marks[i]) continue;
            if (marks[i]) glyphs[i]?.classList.remove(marks[i]!);
            if (mark) glyphs[i]?.classList.add(mark);
            marks[i] = mark;
          }
          frame = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch((error) => {
        console.error(error);
        setFailed(true);
      });
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
    };
  }, [chart]);

  return (
    <>
      <div ref={host} className={hints ? "score hints" : "score"} />
      {failed && <p role="alert">악보를 그리지 못했어요. 새로고침해 주세요.</p>}
    </>
  );
}
