"""VSCO 2 Community Edition(CC0)의 솔로 바이올린 녹음으로 violin/cc0.mp3를 만든다.

받기: git clone --depth 1 https://github.com/sgossner/VSCO-2-CE
사용: python3 make_violin_cc0.py <VSCO-2-CE 폴더>   (ffmpeg(rubberband 포함)와 numpy 필요)
"""
import pathlib, subprocess, sys
import numpy as np

SR = 44100
SLOT, LENGTH = 5.0, 4.5
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/audio/violin/cc0.mp3"
PCM = ["-f", "f32le", "-ac", "2", "-ar", str(SR)]
# 순서는 src/game/audio/violinSamples.ts의 SOUNDS.cc0와 같아야 한다
PITCHES = "C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5".split()
RECORDED = "C4 E4 G4 A4 C5 E5 G5 A5".split()


def midi(pitch):
    return {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}[pitch[0]] + 12 * (int(pitch[1]) + 1)


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


def pcm(raw):
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def envelope(x, seconds):
    n = int(seconds * SR)
    return np.sqrt(np.convolve(np.mean(x**2, axis=1), np.ones(n) / n, "same"))


def cents_off(x, pitch):
    """녹음이 기준 음높이에서 벗어난 정도. 비브라토를 고르게 보려고 2초를 본다"""
    s = x[int(0.5 * SR) : int(2.5 * SR)].mean(1)
    spectrum = np.abs(np.fft.rfft(s * np.hanning(len(s)), 1 << 18))
    freqs = np.fft.rfftfreq(1 << 18, 1 / SR)
    hz = 440 * 2 ** ((midi(pitch) - 69) / 12)
    near = (freqs > hz * 0.975) & (freqs < hz * 1.025)
    weight = spectrum[near] ** 2
    return 1200 * np.log2(np.sum(freqs[near] * weight) / np.sum(weight) / hz)


source = pathlib.Path(sys.argv[1]) / "Strings/Solo Violin/Arco Vib"
sprite = np.zeros((int(SLOT * len(PITCHES) * SR), 2))
for i, pitch in enumerate(PITCHES):
    base = min(RECORDED, key=lambda r: abs(midi(r) - midi(pitch)))
    x = pcm(ffmpeg(["-i", str(source / f"LLVln_ArcoVib_{base}_f.wav"), *PCM, "-"]))
    shift = midi(pitch) - midi(base) - cents_off(x, base) / 100
    # 비브라토 빠르기가 변하지 않게 음높이만 옮긴다
    x = pcm(ffmpeg([*PCM, "-i", "-", "-af", f"rubberband=pitch={2 ** (shift / 12)}:pitchq=quality", *PCM, "-"], x.astype(np.float32).tobytes()))
    # 활이 줄을 긁기 시작하는 조용한 앞부분을 잘라 키를 치자마자 소리가 나게 한다
    loud = envelope(x[: int(4 * SR)], 0.01)
    start = int(np.argmax(loud > 0.25 * np.percentile(loud, 90)))
    note = x[start : start + int(LENGTH * SR)].copy()
    note *= 0.12 / np.sqrt(np.mean(note[: 2 * SR] ** 2))  # 음마다 크기를 맞춘다
    fade = int(0.005 * SR)
    note[:fade] *= np.linspace(0, 1, fade)[:, None]
    note[-SR // 10 :] *= np.linspace(1, 0, SR // 10)[:, None]
    at = int(i * SLOT * SR)
    sprite[at : at + len(note)] = note

peak = np.abs(sprite).max()
OUT.parent.mkdir(parents=True, exist_ok=True)
ffmpeg([*PCM, "-i", "-", "-b:a", "192k", str(OUT)], np.clip(sprite, -1, 1).astype(np.float32).tobytes())
print(OUT, f"{len(sprite) / SR:.0f}s peak {peak:.2f}")
