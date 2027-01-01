"""연우 님 녹음에서 바이올린을 뺀 악기들의 음을 뽑아, 33마디 다장조 캐논(♩=66)의 반주를 만든다.

사용: python3 make_backing.py "<canon v1,v2.zip 경로>"   (ffmpeg(rubberband 포함)와 numpy 필요)
"""
import pathlib, subprocess, sys, tempfile, zipfile
import numpy as np

SR = 44100
SOURCE_BPM, BPM, SEMITONES, BARS = 72, 66, -2, 33  # D장조 → C장조
BAR = 4 * 60 / BPM
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/audio/canon/backing.mp3"


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


def load(path):
    raw = ffmpeg(["-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"])
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def retune(x):
    """조와 빠르기를 우리 악보에 맞춘다"""
    pcm = ["-f", "f32le", "-ac", "2", "-ar", str(SR)]
    shift = f"rubberband=pitch={2 ** (SEMITONES / 12)}:tempo={BPM / SOURCE_BPM}:pitchq=quality"
    raw = ffmpeg([*pcm, "-i", "-", "-af", shift, *pcm, "-"], x.astype(np.float32).tobytes())
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


with tempfile.TemporaryDirectory() as tmp:
    zipfile.ZipFile(sys.argv[1]).extractall(tmp)
    mix = load(f"{tmp}/v1_all.mp3")
    parts = {name: mix - load(f"{tmp}/v1_no-{name}.mp3") for name in ["violin", "piano", "marimba", "flute"]}

# 네 악기 중 어느 것도 아닌 소리가 바닥 화음(첼로·베이스)이다
parts["ground"] = mix - sum(parts.values())
ending = retune(mix - parts.pop("violin"))
parts = {name: retune(x) for name, x in parts.items()}

out = np.zeros((int((BARS * BAR + 5) * SR), 2))


def place(source, source_bar, bar, bars, gain, tail=0.25):
    """source의 source_bar부터 bars마디를 악보의 bar 마디에 겹쳐 놓는다"""
    a = int((source_bar - 1) * BAR * SR)
    clip = source[a : a + int((bars * BAR + tail) * SR)].copy()
    fade_in, fade_out = int(0.008 * SR), int(tail * SR)
    clip[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    clip[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]
    at = int((bar - 1) * BAR * SR)
    clip = clip[: len(out) - at]
    out[at : at + len(clip)] += clip * gain


# 원곡의 두 마디 화음 진행(C G Am Em | F C F G)은 우리 악보와 같아서 두 마디씩 이어 붙인다
LOOPS = {"ground": 9, "piano": 9, "marimba": 5}
# 첫 마디, 악기별 크기. 악보의 셈여림(pp p mf p pp)을 따라 악기가 늘었다 줄었다 한다
SECTIONS = [
    (1, {"ground": 0.6, "piano": 1.0}),
    (9, {"ground": 0.8, "piano": 1.0, "marimba": 0.8}),
    (13, {"ground": 1.0, "piano": 1.0, "marimba": 1.0, "flute": 1.0}),
    (21, {"ground": 0.8, "piano": 1.0, "marimba": 0.7}),
    (25, {"ground": 0.7, "piano": 1.0, "flute": 0.6}),
]
for bar in range(1, BARS, 2):
    gains = [g for first, g in SECTIONS if first <= bar][-1]
    for name, gain in gains.items():
        if name == "flute":
            # 플루트는 네 마디짜리 주제(원곡 7~10마디)를 이어 분다
            place(parts[name], 7 + (bar - 13) % 4, bar, 2, gain)
        else:
            place(parts[name], LOOPS[name], bar, 2, gain)
place(ending, 17, BARS, 1, 0.8, tail=4.0)

out *= 0.9 / np.abs(out).max()
OUT.parent.mkdir(parents=True, exist_ok=True)
ffmpeg(["-f", "f32le", "-ac", "2", "-ar", str(SR), "-i", "-", "-b:a", "192k", str(OUT)], out.astype(np.float32).tobytes())
print(OUT, f"{len(out) / SR:.1f}s")
