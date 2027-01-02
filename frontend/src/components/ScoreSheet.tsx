import { useEffect, useRef, useState } from "react";
import { Articulation, Barline, Beam, Formatter, Modifier, Renderer, Stave, StaveHairpin, StaveNote, Tremolo, Voice } from "vexflow/bravura";
import { COUNT_IN } from "../game/score/backing";
import { BEAT, type ChartNote, DOUBLE_BAR_AFTER, DYNAMICS, HAIRPINS, LINES, TEMPO } from "../game/score/canonInC";

export type Mark = "hit" | "fail" | null;

const WIDTH = 900;
const HEIGHT = 132;
const SVG_NS = "http://www.w3.org/2000/svg";
const REST_WEIGHT = 6;

type Drawn = {
  root: HTMLDivElement;
  /** 판정선이 이 줄에 들어오는 시각 */
  start: number;
  /** 시각과 가로 위치의 짝. 판정선은 이 사이를 일정한 속도로 움직인다 */
  anchors: { t: number; x: number }[];
  cursor: SVGLineElement;
};

type Clef = "treble" | "bass";

function toStaveNote(n: ChartNote, clef: Clef) {
  const note = new StaveNote({ keys: [`${n.pitch[0].toLowerCase()}/${n.pitch[1]}`], duration: n.value, clef, autoStem: true });
  return n.roll ? note.addModifier(new Tremolo(3)) : note;
}

const isBeamed = (n: ChartNote) => n.value === "8" || n.value === "16";

/** 8분음표만 있는 마디는 두 박씩, 나머지는 한 박씩 잇는다. 원본 악보와 같다. */
function beamGroups(notes: ChartNote[], drawn: StaveNote[]) {
  const span = notes.every((n) => n.value === "8") ? 2 : 1;
  const groups = new Map<number, StaveNote[]>();
  notes.forEach((n, i) => {
    if (!isBeamed(n)) return;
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

function drawLine(root: HTMLDivElement, chart: ChartNote[], clef: Clef, [first, last]: [number, number], glyphs: (SVGElement | undefined)[]): Drawn {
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
  // 첫 줄 맨 앞에는 박을 세는 동안 판정선이 지나갈 쉬는 마디를 둔다. 판정과 점수에는 들어가지 않는다
  const lead = first === 1 ? 1 : 0;
  // 음이 많은 마디를 넓게 잡되, 2분음표 마디가 너무 좁아지지 않게 한다
  const weights = bars.map((b) => Math.max(b.length, 5));
  const head = first === 1 ? 62 : 38;
  const unit = (WIDTH - 16 - head) / weights.reduce((a, b) => a + b, lead * REST_WEIGHT);

  const notesByBar: StaveNote[][] = [];
  const stavesByBar: Stave[] = [];
  let x = 8;
  let restStart = 0;
  if (lead) {
    const stave = new Stave(x, 0, REST_WEIGHT * unit + head);
    x += stave.getWidth();
    stave.setBegBarType(Barline.type.NONE);
    stave.addClef(clef).addTimeSignature("4/4");
    stave.setContext(ctx).draw();
    const rest = new StaveNote({ keys: ["d/5"], duration: "wr", alignCenter: true });
    const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables([rest]);
    new Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX());
    voice.draw(ctx, stave);
    restStart = stave.getNoteStartX();
  }
  bars.forEach((bar, i) => {
    const measure = first + i;
    const width = weights[i] * unit + (i === 0 && !lead ? head : 0);
    const stave = new Stave(x, 0, width);
    x += width;
    stave.setBegBarType(Barline.type.NONE);
    if (i === 0 && !lead) stave.addClef(clef);
    if (measure === LINES[LINES.length - 1][1]) stave.setEndBarType(Barline.type.END);
    else if (DOUBLE_BAR_AFTER.includes(measure)) stave.setEndBarType(Barline.type.DOUBLE);
    stave.setContext(ctx).draw();

    const notes = bar.map((n) => toStaveNote(n, clef));
    if (bar[0].value === "w") notes[0].addModifier(new Articulation("a@a").setPosition(Modifier.Position.ABOVE));
    const beams = beamGroups(bar, notes).map((g) => new Beam(g, true));
    const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables(notes);
    new Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX() - 12);
    voice.draw(ctx, stave);
    beams.forEach((b) => b.setContext(ctx).draw());
    notesByBar.push(notes);
    stavesByBar.push(stave);
  });

  for (const h of HAIRPINS) {
    const from = Math.max(h.from, first);
    const to = Math.min(h.to, last);
    if (from > to) continue;
    const end = notesByBar[to - first];
    new StaveHairpin({ firstNote: notesByBar[from - first][0], lastNote: end[end.length - 1] }, h.type === "cresc" ? StaveHairpin.type.CRESC : StaveHairpin.type.DECRESC)
      .setContext(ctx)
      .setPosition(Modifier.Position.BELOW)
      .draw();
  }

  const anchors: Drawn["anchors"] = lead ? [{ t: -COUNT_IN * BEAT, x: restStart }] : [];
  const bottom = stavesByBar[0].getYForLine(4);
  bars.forEach((bar, i) =>
    bar.forEach((n, k) => {
      const note = notesByBar[i][k];
      const center = note.getAbsoluteX() + 6;
      glyphs[n.noteId] = note.getSVGElement();
      // 판정 표시가 이 음표 위치를 찾을 때 쓴다
      glyphs[n.noteId]?.setAttribute("data-note", String(n.noteId));
      anchors.push({ t: n.startTime, x: center });
      svgElement(svg, "text", { x: center, y: bottom + 46, class: "hint", "text-anchor": "middle" }).textContent = n.key;
    }),
  );
  bars.forEach((_, i) => {
    const mark = DYNAMICS[first + i];
    if (mark) svgElement(svg, "text", { x: notesByBar[i][0].getAbsoluteX(), y: bottom + 32, class: "dynamic" }).textContent = mark;
  });
  if (first === 1) svgElement(svg, "text", { x: 46, y: 26, class: "tempo" }).textContent = TEMPO;
  else svgElement(svg, "text", { x: 8, y: 30, class: "measure-no" }).textContent = String(first);

  const tail = bars[bars.length - 1].at(-1)!;
  anchors.push({ t: tail.startTime + tail.duration, x: x - 6 });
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
  clef: Clef;
  /** 난이도에 따라 고른 악보 */
  chart: ChartNote[];
  /** 지금 악보 시각(초). 연주 중이 아니면 null */
  time: () => number | null;
  markOf: (noteId: number, time: number | null) => Mark;
  hints: boolean;
  /** 연주 중이 아닐 때 미리 보여 줄 시작 지점(초). 0이면 곡 처음 */
  preview: number;
};

/** 두 줄 악보. 지금 줄과 다음 줄을 보여주고 판정선이 따라간다. 프레임마다 React를 다시 그리지 않는다. */
export function ScoreSheet({ clef, chart, time, markOf, hints, preview }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ time, markOf, preview });
  latest.current = { time, markOf, preview };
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
          return drawLine(root, chart, clef, range, glyphs);
        });
        const marks: Mark[] = chart.map(() => null);
        const tick = () => {
          const t = latest.current.time();
          // 시작 전에는 고른 시작 마디가 있는 줄을 보여 주고 판정선을 거기에 세워 둔다
          const at = t ?? (latest.current.preview || null);
          let current = 0;
          if (at !== null) while (current < lines.length - 1 && lines[current + 1].start <= at) current++;
          const top = Math.min(current, lines.length - 2);
          lines.forEach((line, i) => {
            line.root.style.display = i === top || i === top + 1 ? "" : "none";
            line.cursor.style.display = i === current && at !== null && at >= line.start ? "" : "none";
          });
          if (at !== null && at >= lines[current].start) {
            const x = xAt(lines[current].anchors, at);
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
  }, [chart, clef]);

  return (
    <>
      <div ref={host} className={hints ? "score hints" : "score"} />
      {failed && <p role="alert">악보를 그리지 못했어요. 새로고침해 주세요.</p>}
    </>
  );
}
