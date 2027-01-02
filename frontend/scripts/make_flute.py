"""VSCO 2 Community Edition(CC0)의 플루트 녹음으로 flute/cc0.mp3를 만든다.

받기: git clone --depth 1 https://github.com/sgossner/VSCO-2-CE
사용: python3 make_flute.py <VSCO-2-CE 폴더>   (ffmpeg, numpy, librosa 필요)
"""
import pathlib, subprocess, sys
import librosa
import numpy as np

SR = 44100
SLOT, LENGTH = 5.0, 4.5
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/audio/flute/cc0.mp3"
# 순서는 src/game/audio/fluteSamples.ts의 PITCHES와 같아야 한다
PITCHES = "G4 A4 B4 C5 D5 E5".split()
# 녹음한 음 → 파일 이름의 음. 이 저장소의 플루트 파일 이름은 실제보다 한 옥타브 낮게 적혀 있다
RECORDED = {"E4": "E3", "A4": "A3", "C5": "C4", "E5": "E4"}
START = 1.5  # 녹음이 천천히 커지므로 소리와 비브라토가 자리 잡은 뒤부터 쓴다(초)


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


def read(path):
    # 두 마이크를 섞으면 음에 따라 소리가 지워져서 왼쪽 하나만 쓴다
    return np.frombuffer(ffmpeg(["-i", str(path), "-af", "pan=mono|c0=c0", "-f", "f32le", "-ar", str(SR), "-"]), np.float32).astype(np.float64)


def retune(x, hz, base_hz):
    """녹음의 평균 음높이를 재서 목표 음에 맞춘다. 비브라토는 그대로 둔다"""
    f0 = librosa.yin(x, fmin=base_hz * 0.94, fmax=base_hz * 1.06, sr=SR, frame_length=2048, hop_length=256)
    rate = hz / float(np.median(f0))
    at = np.arange(0, len(x) - 1, rate)
    return np.interp(at, np.arange(len(x)), x)


source = pathlib.Path(sys.argv[1]) / "Woodwinds/Flute/expvib"
sprite = np.zeros(int(SLOT * len(PITCHES) * SR))
for i, pitch in enumerate(PITCHES):
    hz = librosa.note_to_hz(pitch)
    base = min(RECORDED, key=lambda r: abs(np.log2(hz / librosa.note_to_hz(r))))
    x = read(source / f"LDFlute_expvib_{RECORDED[base]}_v1_1.wav")[int(START * SR) : int((START + LENGTH + 1.5) * SR)]
    x = retune(x, hz, librosa.note_to_hz(base))[: int(LENGTH * SR)]
    # 음 안에서 커지는 것을 펴서 끄는 동안 같은 크기로 들리게 한다
    n = int(0.25 * SR)
    level = np.sqrt(np.convolve(x**2, np.ones(n) / n, "same"))
    level[: SR // 8] = level[SR // 8]
    level[-SR // 8 :] = level[-SR // 8]
    note = x * (0.11 / level)
    fade = int(0.01 * SR)
    note[:fade] *= np.linspace(0, 1, fade)
    note[-SR // 10 :] *= np.linspace(1, 0, SR // 10)
    at = int(i * SLOT * SR)
    sprite[at : at + len(note)] = note

OUT.parent.mkdir(parents=True, exist_ok=True)
peak = np.abs(sprite).max()
ffmpeg(["-f", "f32le", "-ac", "1", "-ar", str(SR), "-i", "-", "-b:a", "128k", str(OUT)], np.clip(sprite, -1, 1).astype(np.float32).tobytes())
print(OUT, f"{len(sprite) / SR:.0f}s peak {peak:.2f}")
