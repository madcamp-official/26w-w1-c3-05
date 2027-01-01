/** 녹음에서 음 하나를 잘라 내는 계산. 브라우저 오디오와 분리돼 있어 검사할 수 있다. */
import type { Note } from "../score/types";

/** 전체 합주에서 바이올린을 뺀 녹음을 빼면 바이올린만 남는다 */
export function subtract(all: Float32Array, rest: Float32Array) {
  const out = new Float32Array(all.length);
  for (let i = 0; i < all.length; i++) out[i] = all[i] - (rest[i] ?? 0);
  return out;
}

/**
 * 녹음 속 음표 가운데 이 높이, 이 길이의 음을 내기에 가장 좋은 것을 고른다.
 * 길이가 충분한 것, 그중 악보상 위치(at)에 가까운 것. 충분한 것이 없으면 가장 긴 것.
 */
export function pickSource(recorded: Note[], pitch: string, duration: number, at = 0): Note | null {
  const usable = (n: Note) => Math.min(n.duration, duration);
  return (
    recorded
      .filter((n) => n.pitch === pitch)
      .sort((a, b) => usable(b) - usable(a) || Math.abs(a.startTime - at) - Math.abs(b.startTime - at))[0] ?? null
  );
}

const CROSSFADE = 0.04;

/**
 * [from, from+have) 구간을 want 길이로 만든다(모두 표본 수).
 * 모자라면 음의 가운데 부분을 파형이 가장 잘 이어지는 자리에서 겹쳐 이어 붙인다.
 */
export function stretch(source: Float32Array, from: number, have: number, want: number, sampleRate: number) {
  const out = new Float32Array(want);
  const head = source.subarray(from, from + Math.min(want, have));
  out.set(head);
  if (want <= have) return out;

  const fade = Math.min(Math.floor(CROSSFADE * sampleRate), Math.floor(have / 5));
  const loopFrom = from + Math.floor(have * 0.3);
  const loopTo = from + Math.floor(have * 0.8);
  const search = Math.min(Math.floor(sampleRate / 200), loopTo - loopFrom - 2 * fade);
  // 끝부분은 음이 잦아들거나 다음 음으로 넘어가므로 그 앞에서 이어 붙인다
  let end = Math.floor(have * 0.8);
  while (end < want) {
    const joint = end - fade;
    let start = loopFrom;
    let best = -Infinity;
    for (let shift = 0; shift < Math.max(1, search); shift++) {
      let dot = 0;
      for (let i = 0; i < fade; i += 4) dot += out[joint + i] * source[loopFrom + shift + i];
      if (dot > best) {
        best = dot;
        start = loopFrom + shift;
      }
    }
    const length = Math.min(loopTo - start, want - joint);
    for (let i = 0; i < length; i++) {
      const mix = i < fade ? i / fade : 1;
      out[joint + i] = out[joint + i] * (1 - mix) + source[start + i] * mix;
    }
    if (joint + length <= end) break;
    end = joint + length;
  }
  return out;
}
