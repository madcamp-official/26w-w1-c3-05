"""연우 님 녹음에서 악기 음을 뽑아 33마디 다장조 캐논(♩=66)에 쓸 음원을 만든다.

- backing.mp3: 바이올린을 뺀 악기들의 합주
- backing-noflute.mp3: 플루트를 불 때의 합주. backing.mp3에서 플루트를 뺀 것
- violin.mp3: 키를 칠 때 내는 바이올린 한 음씩(SLOT초 간격)

사용: python3 make_backing.py "<canon v1,v2.zip 경로>"   (ffmpeg(rubberband 포함)와 numpy 필요)
"""
import pathlib, subprocess, sys, tempfile, zipfile
import numpy as np

SR = 44100
SOURCE_BPM, BPM, SEMITONES, BARS = 72, 66, -2, 33  # D장조 → C장조
BEAT = 60 / BPM
BAR = 4 * BEAT
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/audio/canon/backing.mp3"


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


def load(path):
    raw = ffmpeg(["-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"])
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def retune(x, slow=1):
    """조와 빠르기를 우리 악보에 맞춘다. slow배로 느리게 늘일 수 있다"""
    pcm = ["-f", "f32le", "-ac", "2", "-ar", str(SR)]
    shift = f"rubberband=pitch={2 ** (SEMITONES / 12)}:tempo={BPM / SOURCE_BPM / slow}:pitchq=quality"
    raw = ffmpeg([*pcm, "-i", "-", "-af", shift, *pcm, "-"], x.astype(np.float32).tobytes())
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


with tempfile.TemporaryDirectory() as tmp:
    zipfile.ZipFile(sys.argv[1]).extractall(tmp)
    mix = load(f"{tmp}/v1_all.mp3")
    parts = {name: mix - load(f"{tmp}/v1_no-{name}.mp3") for name in ["violin", "piano", "marimba", "flute"]}

# 네 악기 중 어느 것도 아닌 소리가 바닥 화음(첼로·베이스)이다
parts["ground"] = mix - sum(parts.values())
violin_stem = parts.pop("violin")
ending = retune(mix - violin_stem)
ending_noflute = retune(mix - violin_stem - parts["flute"])
# 녹음의 화음은 한 박마다 바뀌지만 우리 선율은 두 박마다 바뀌는 화음에 맞춰 쓰여 있다.
# 플루트 선율은 두 배로 늘이고, 나머지는 타격이 흐려지지 않게 한 박씩 두 번 이어 붙여 맞춘다
parts = {name: retune(x, 2 if name == "flute" else 1) for name, x in parts.items()}

def place(out, source, source_beat, beat, beats, gain, tail=0.25, lead=0.0):
    """source의 source_beat부터 beats박을 악보의 beat 자리에 겹쳐 놓는다. 박은 0부터 세고, lead초만큼 일찍 자른다"""
    lead = min(lead, beat * BEAT)
    a = round((source_beat * BEAT - lead) * SR)
    clip = source[a : a + int((beats * BEAT + tail) * SR)].copy()
    fade_in, fade_out = int(0.008 * SR), int(tail * SR)
    clip[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    clip[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]
    at = round((beat * BEAT - lead) * SR)
    clip = clip[: len(out) - at]
    out[at : at + len(clip)] += clip * gain


# 두 박마다 바뀌는 화음 여덟 개(C G Am Em F C F G)가 네 마디를 이룬다. 녹음에서는 이 마디부터 두 마디에 들어 있다
LOOPS = {"ground": 9, "piano": 9, "marimba": 5}
# 첫 마디, 악기별 크기. 악보의 셈여림(pp p mf p pp)을 따라 악기가 늘었다 줄었다 한다
SECTIONS = [
    (1, {"ground": 0.6, "piano": 1.0}),
    (9, {"ground": 0.8, "piano": 1.0, "marimba": 0.8}),
    (13, {"ground": 1.0, "piano": 1.0, "marimba": 1.0, "flute": 1.0}),
    (21, {"ground": 0.8, "piano": 1.0, "marimba": 0.7}),
    (25, {"ground": 0.7, "piano": 1.0, "flute": 0.6}),
]
def mixdown(ending, flute):
    out = np.zeros((int((BARS * BAR + 5) * SR), 2))
    for bar in range(1, BARS, 4):
        gains = [g for first, g in SECTIONS if first <= bar][-1]
        at = (bar - 1) * 4
        for name, gain in gains.items():
            if name == "flute":
                # 플루트는 네 마디짜리 주제(원곡 7~10마디)를 두 배로 늘여 여덟 마디 동안 분다
                if flute:
                    place(out, parts[name], 2 * (7 - 1) * 4 + (bar - 13) % 8 * 4, at, 16, gain)
            else:
                # 다음 화음을 치는 소리가 끝에 딸려 오지 않게 조금 일찍 자른다
                for i in range(16):
                    place(out, parts[name], (LOOPS[name] - 1) * 4 + i // 2, at + i, 1, gain, tail=0.015, lead=0.03)
    place(out, ending, (17 - 1) * 4, (BARS - 1) * 4, 4, 0.8, tail=4.0)
    return out


def save(out, path):
    ffmpeg(["-f", "f32le", "-ac", "2", "-ar", str(SR), "-i", "-", "-b:a", "192k", str(path)], out.astype(np.float32).tobytes())
    print(path, f"{len(out) / SR:.1f}s")


full = mixdown(ending, True)
scale = 0.9 / np.abs(full).max()  # 플루트를 뺀 합주도 같은 크기로 맞춘다
OUT.parent.mkdir(parents=True, exist_ok=True)
save(full * scale, OUT)
save(mixdown(ending_noflute, False) * scale, OUT.with_name("backing-noflute.mp3"))

# ---- 바이올린 한 음씩 ----
# 우리 악보의 음 = (녹음에서 가져올 마디, 박, 박 길이). 녹음의 음은 우리 음보다 온음 높다(D장조)
# 순서는 src/game/audio/violinSamples.ts의 SAMPLE_PITCHES와 같아야 한다
NOTES = {
    "D4": (6, 3, 1), "E4": (6, 1, 1), "F4": (6, 0, 1), "G4": (4, 1, 1), "A4": (4, 0, 1), "B4": (3, 3, 1),
    "C5": (3, 2, 1), "D5": (3, 1, 1), "E5": (3, 0, 1), "F5": (12, 0, 0.5), "G5": (7, 1, 0.5), "A5": (12, 0.5, 0.5),
}
SLOT, LENGTH = 5.0, 4.5


def isolate(x, frequency):
    """앞 음의 울림이 섞여 있어, 이 음의 배음만 남긴다"""
    spectrum = np.fft.rfft(x, axis=0)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    harmonic = np.maximum(1, np.round(freqs / frequency))
    off = np.abs(freqs / (harmonic * frequency) - 1)
    mask = np.clip((0.035 - off) / 0.015, 0, 1)  # 2%까지는 그대로, 3.5% 밖은 버린다
    return np.fft.irfft(spectrum * mask[:, None], len(x), axis=0)


def sustain(x, frequency):
    """짧은 음의 가운데를 파형 주기에 맞춰 겹쳐 이어 LENGTH초로 늘인다"""
    want, fade = int(LENGTH * SR), int(0.04 * SR)
    lo, hi = int(len(x) * 0.3), int(len(x) * 0.85)
    period = int(SR / frequency) + 1
    out = x[:hi].copy()
    while len(out) < want:
        tail = out[-fade:]
        score = [np.sum(tail * x[i : i + fade]) / (np.linalg.norm(x[i : i + fade]) + 1e-9) for i in range(lo, lo + period * 2)]
        start = lo + int(np.argmax(score))
        ramp = np.linspace(0, 1, fade)[:, None]
        out[-fade:] = tail * (1 - ramp) + x[start : start + fade] * ramp
        out = np.concatenate([out, x[start + fade : hi]])
    return out[:want]


with tempfile.TemporaryDirectory() as tmp:
    zipfile.ZipFile(sys.argv[1]).extractall(tmp)
    violin = load(f"{tmp}/v1_all.mp3") - load(f"{tmp}/v1_no-violin.mp3")
violin = retune(violin)
sprite = np.zeros((int(SLOT * len(NOTES) * SR), 2))
for i, (pitch, (bar, beat, beats)) in enumerate(NOTES.items()):
    a = int(((bar - 1) * 4 + beat) * 60 / BPM * SR)
    clip = violin[a : a + int(beats * 60 / BPM * SR)]
    semitone = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}[pitch[0]] + 12 * (int(pitch[1]) + 1)
    frequency = 440 * 2 ** ((semitone - 69) / 12)
    note = isolate(sustain(clip, frequency), frequency)
    # 이어 붙인 자리에서 크기가 출렁이지 않게 고르고, 음마다 크기를 맞춘다
    window = np.ones(int(0.1 * SR)) / int(0.1 * SR)
    power = np.convolve(np.mean(note**2, axis=1), window, "same")
    note *= (0.18 / np.sqrt(np.maximum(power, 0.25 * np.median(power))))[:, None]
    note[: int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))[:, None]
    at = int(i * SLOT * SR)
    sprite[at : at + len(note)] = note
VIOLIN = OUT.with_name("violin.mp3")
ffmpeg(["-f", "f32le", "-ac", "2", "-ar", str(SR), "-i", "-", "-b:a", "192k", str(VIOLIN)], np.clip(sprite, -1, 1).astype(np.float32).tobytes())
print(VIOLIN, f"{len(sprite) / SR:.1f}s")
