import type { Note, NoteKey } from "../score/types";
import { type Feat, type Judgment, type JudgmentEvent, type Rules, GAUGE_DELTA, START_GAUGE, WEIGHT } from "./rules";

export type Hit = { judgment: Judgment; index: number; offset: number } | { judgment: "EXTRA" };

/** 공연 한 번의 판정 상태. 시간은 모두 악보 시각(초)이고, 화면이나 소리는 다루지 않는다. */
export class Judge {
  /** 음표 순서대로의 판정. 아직이면 null */
  readonly results: (Judgment | null)[];
  /** EXTRA까지 발생 순서대로 기록한다. 서버 요청의 judgments와 같은 구조다. */
  readonly judgments: JudgmentEvent[] = [];
  readonly counts: Record<Judgment, number> = { PERFECT: 0, GREAT: 0, GOOD: 0, WRONG: 0, MISS: 0 };
  gauge = START_GAUGE;
  combo = 0;
  maxCombo = 0;
  extraHits = 0;
  /** 이 번호보다 앞의 음표는 모두 판정이 끝났다 */
  private first = 0;

  /** 인내심의 바닥. 0보다 크게 두면 게임 오버가 나지 않는다(테스트용) */
  floor = 0;

  constructor(private readonly notes: Note[], private readonly rules: Rules) {
    this.results = notes.map(() => null);
  }

  get over() {
    return this.gauge <= 0;
  }

  get done() {
    return this.judgments.length - this.extraHits === this.notes.length;
  }

  /** 끝까지 마쳤고 WRONG, MISS, 박자 밖 입력이 하나도 없다. API 명세의 is_max_combo */
  get isMaxCombo() {
    return this.done && !this.over && this.counts.WRONG + this.counts.MISS + this.extraHits === 0;
  }

  /** MAX COMBO이면서 모든 음표가 PERFECT. API 명세의 is_perfect_play */
  get isPerfectPlay() {
    return this.isMaxCombo && this.counts.PERFECT === this.notes.length;
  }

  /** 둘 다 되면 PERFECT PLAY 하나만 */
  get feat(): Feat | null {
    return this.isPerfectPlay ? "perfect" : this.isMaxCombo ? "max" : null;
  }

  /** 100,000점 만점. 마지막에 한 번만 반올림한다 */
  get score() {
    const sum = (Object.keys(WEIGHT) as Judgment[]).reduce((s, j) => s + this.counts[j] * WEIGHT[j], 0);
    return Math.round((100000 * sum) / this.notes.length);
  }

  /** 판정 구간이 지나간 음표를 MISS로 처리하고, 새로 처리한 개수를 돌려준다. */
  advance(time: number) {
    let missed = 0;
    while (!this.over && this.first < this.notes.length) {
      if (this.results[this.first] === null) {
        if (time <= this.notes[this.first].startTime + this.rules.window.GOOD) break;
        this.record(this.first, "MISS");
        missed++;
      }
      this.first++;
    }
    return missed;
  }

  /** 키를 누른 순간만 본다. 게임 오버 뒤이거나 곡 시작 전의 손풀기면 null */
  press(key: NoteKey, time: number): Hit | null {
    this.advance(time);
    if (this.over || this.done) return null;
    const { window } = this.rules;
    // 구간이 겹치면 누른 시점에 가장 가까운 미판정 음표를 고른다
    let index = -1;
    let offset = Infinity;
    for (let i = this.first; i < this.notes.length; i++) {
      const diff = time - this.notes[i].startTime;
      if (diff < -window.GOOD) break;
      // 두 키를 함께 치는 자리(같은 시각)에서는 누른 키의 음표를 먼저 고른다
      const closer = Math.abs(diff) < Math.abs(offset) || (diff === offset && this.notes[i].key === key && this.notes[index].key !== key);
      if (this.results[i] === null && Math.abs(diff) <= window.GOOD && closer) {
        index = i;
        offset = diff;
      }
    }
    if (index < 0) {
      if (time < this.notes[0].startTime - window.GOOD) return null;
      this.extraHits++;
      this.judgments.push("EXTRA");
      this.change(GAUGE_DELTA.EXTRA);
      return { judgment: "EXTRA" };
    }
    const miss = Math.abs(offset);
    const judgment: Judgment =
      key !== this.notes[index].key ? "WRONG" : miss <= window.PERFECT ? "PERFECT" : miss <= window.GREAT ? "GREAT" : "GOOD";
    this.record(index, judgment);
    return { judgment, index, offset };
  }

  private record(index: number, judgment: Judgment) {
    this.results[index] = judgment;
    this.judgments.push(judgment);
    this.counts[judgment]++;
    this.combo = judgment === "WRONG" || judgment === "MISS" ? 0 : this.combo + 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.change(GAUGE_DELTA[judgment]);
  }

  private change(by: number) {
    this.gauge = Math.min(100, Math.max(this.floor, this.gauge + by));
  }
}
