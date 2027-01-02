"""VSCO 2 Community Edition(CC0)의 큰북·심벌즈 녹음으로 percussion/cc0.mp3를 만든다.

받기: git clone --depth 1 https://github.com/sgossner/VSCO-2-CE
사용: python3 make_percussion.py <VSCO-2-CE 폴더>   (ffmpeg와 numpy 필요)
"""
import pathlib, subprocess, sys
import numpy as np

SR = 44100
SLOT, LENGTH = 5.0, 4.0
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/audio/percussion/cc0.mp3"
PCM = ["-f", "f32le", "-ac", "1", "-ar", str(SR)]
# (녹음, 첫 0.4초의 크기). 순서는 src/game/audio/percussionSamples.ts의 SLOTS와 같아야 한다
SOUNDS = [
    ("BDrumNewhit_v5_rr1_Sum", 0.16),  # 큰북
    ("susCymb1-hitstick_f_rr1", 0.13),  # 세워 둔 심벌을 채로 친 소리
]


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


source = pathlib.Path(sys.argv[1]) / "Percussion"
sprite = np.zeros(int(SLOT * len(SOUNDS) * SR))
for i, (name, loudness) in enumerate(SOUNDS):
    x = np.frombuffer(ffmpeg(["-i", str(source / f"{name}.wav"), *PCM, "-"]), np.float32).astype(np.float64)
    start = int(np.argmax(np.abs(x) > 0.1 * np.abs(x).max()))
    x = x[start : start + int(LENGTH * SR)].copy()
    x *= loudness / np.sqrt(np.mean(x[: int(0.4 * SR)] ** 2))
    x = 0.8 * np.tanh(x / 0.8)  # 심벌의 날카로운 첫 봉우리만 눌러, 작게 들리지 않게 키운다
    fade = int(min(1.0 * SR, len(x) // 2))
    x[-fade:] *= np.linspace(1, 0, fade)
    at = int(i * SLOT * SR)
    sprite[at : at + len(x)] = x

OUT.parent.mkdir(exist_ok=True)
print(OUT, f"peak {np.abs(sprite).max():.2f}")
ffmpeg([*PCM, "-i", "-", "-b:a", "160k", str(OUT)], np.clip(sprite, -1, 1).astype(np.float32).tobytes())
