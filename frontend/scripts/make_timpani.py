"""VSCO 2 Community Edition(CC0)의 팀파니 녹음으로 timpani/cc0.mp3를 만든다.

받기: git clone --depth 1 https://github.com/sgossner/VSCO-2-CE
사용: python3 make_timpani.py <VSCO-2-CE 폴더>   (ffmpeg와 numpy 필요)
"""
import pathlib, subprocess, sys
import numpy as np

SR = 44100
SLOT, LENGTH = 5.0, 4.5
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/audio/timpani/cc0.mp3"
PCM = ["-f", "f32le", "-ac", "1", "-ar", str(SR)]
# (녹음, 녹음의 음높이 Hz, 맞출 음높이 Hz, 롤인지). 순서는 src/game/audio/timpaniSamples.ts의 SLOTS와 같아야 한다
SOUNDS = [
    ("Timpani1_Hit_v3_rr1_Sum", 89.7, 98.00, False),  # G2
    ("Timpani2_Hit_v3_rr1_Sum", 122.1, 110.00, False),  # A2
    ("Timpani3_Hit_v3_rr1_Sum", 142.7, 130.81, False),  # C3
    ("Timpani4_Hit_v3_rr1_Sum", 168.9, 174.61, False),  # F3
    ("Rolls/Timpani1_Roll_v5_rr1_Sum", 92.0, 98.00, True),  # G2 롤
    ("Rolls/Timpani2_Roll_v5_rr1_Sum", 127.9, 130.81, True),  # C3 롤
]


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


source = pathlib.Path(sys.argv[1]) / "Percussion/Timpani"
sprite = np.zeros(int(SLOT * len(SOUNDS) * SR))
for i, (name, recorded, wanted, roll) in enumerate(SOUNDS):
    # 북채 소리가 흐려지지 않게 늘이지 않고 재생 속도만 바꿔 음을 맞춘다
    rate = round(SR * wanted / recorded)
    x = np.frombuffer(ffmpeg(["-i", str(source / f"{name}.wav"), "-af", f"aresample={SR},asetrate={rate},aresample={SR}", *PCM, "-"]), np.float32).astype(np.float64)
    start = int(np.argmax(np.abs(x) > 0.1 * np.abs(x).max()))
    x = x[start : start + int(LENGTH * SR)].copy()
    head = x[: int((2.0 if roll else 0.4) * SR)]
    x *= (0.1 if roll else 0.13) / np.sqrt(np.mean(head**2))  # 북마다 크기를 맞춘다
    fade = int(0.5 * SR)
    x[-fade:] *= np.linspace(1, 0, fade)
    at = int(i * SLOT * SR)
    sprite[at : at + len(x)] = x

print(OUT, f"peak {np.abs(sprite).max():.2f}")
ffmpeg([*PCM, "-i", "-", "-b:a", "160k", str(OUT)], np.clip(sprite, -1, 1).astype(np.float32).tobytes())
