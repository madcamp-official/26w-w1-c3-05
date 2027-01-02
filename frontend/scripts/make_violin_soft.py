"""VSCO 2 Community Edition(CC0)의 솔로 바이올린 여린(p) 녹음으로 violin/soft.mp3를 만든다.

cc0.mp3(센 f 녹음)는 끄는 음이 거칠고 음마다 음색과 크기가 달라서, 여린 녹음을 골라 고르게 다듬는다.
받기: git clone --depth 1 https://github.com/sgossner/VSCO-2-CE
사용: python3 make_violin_soft.py <VSCO-2-CE 폴더>   (ffmpeg, numpy, librosa 필요)
"""
import pathlib, subprocess, sys
import librosa
import numpy as np

SR = 44100
SLOT, LENGTH = 5.0, 4.5
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/audio/violin/soft.mp3"
# 순서는 src/game/audio/violinSamples.ts의 SOUNDS.soft와 같아야 한다
PITCHES = "C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5".split()
RECORDED = "C4 E4 G4 A4 C5 E5 G5 A5".split()
VIBRATO_KEEP = 0.5  # 녹음의 비브라토를 이만큼만 남긴다
BRIGHT_LIMIT = 0.05  # 2.5kHz 위 소리가 차지할 수 있는 몫. 넘으면 깎아서 쨍한 음을 누른다


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


def read(path):
    # 두 마이크를 섞으면 음에 따라 소리가 지워져서 왼쪽 하나만 쓴다
    return np.frombuffer(ffmpeg(["-i", str(path), "-af", "pan=mono|c0=c0", "-f", "f32le", "-ar", str(SR), "-"]), np.float32).astype(np.float64)


def envelope(x, seconds):
    n = int(seconds * SR)
    return np.sqrt(np.convolve(x**2, np.ones(n) / n, "same"))


def retune(x, hz, base_hz):
    """녹음의 음높이를 따라가며 목표 음에 맞춘다. 느리게 흐르는 음정은 펴고 비브라토는 줄인다"""
    hop = 256
    f0 = librosa.yin(x, fmin=base_hz * 0.94, fmax=base_hz * 1.06, sr=SR, frame_length=2048, hop_length=hop)
    cents = 1200 * np.log2(f0 / base_hz)
    cents = np.clip(np.convolve(np.pad(cents, 2, "edge"), np.ones(5) / 5, "valid"), -50, 50)
    wide = int(0.4 * SR / hop) | 1  # 비브라토 두 번 남짓의 평균이 느린 흐름이다
    drift = np.convolve(np.pad(cents, wide // 2, "edge"), np.ones(wide) / wide, "valid")
    now = base_hz * 2 ** ((drift + (cents - drift)) / 1200)
    want = hz * 2 ** (VIBRATO_KEEP * (cents - drift) / 1200)
    rate = np.interp(np.arange(len(x)), np.arange(len(want)) * hop, want / now)
    at = np.cumsum(rate) - rate[0]
    return np.interp(at[at < len(x) - 1], np.arange(len(x)), x)


def soften(x):
    """쨍한 높은 소리를 한도까지 낮춘다"""
    spectrum = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    power = np.abs(spectrum) ** 2
    high = np.clip((f - 1800) / 1400, 0, 1)  # 1.8~3.2kHz에서 서서히 걸린다
    upper = power[f > 2500].sum()
    lower = power.sum() - upper
    cut = min(1.0, np.sqrt(BRIGHT_LIMIT / (1 - BRIGHT_LIMIT) * lower / upper))
    return np.fft.irfft(spectrum * (1 - high * (1 - cut)), len(x))


source = pathlib.Path(sys.argv[1]) / "Strings/Solo Violin/Arco Vib"
sprite = np.zeros(int(SLOT * len(PITCHES) * SR))
for i, pitch in enumerate(PITCHES):
    hz = librosa.note_to_hz(pitch)
    base = min(RECORDED, key=lambda r: abs(np.log2(hz / librosa.note_to_hz(r))))
    x = read(source / f"LLVln_ArcoVib_{base}_p.wav")
    # 여린 녹음은 천천히 커지므로, 활이 자리 잡은 곳부터 쓴다
    loud = envelope(x[: 6 * SR], 0.05)
    start = int(np.argmax(loud > 0.4 * np.percentile(loud, 90)))
    x = x[start : start + int((LENGTH + 1) * SR)]
    x = soften(retune(x, hz, librosa.note_to_hz(base)))[: int(LENGTH * SR)]
    # 음 안에서 커지고 작아지는 것을 펴서 끄는 동안 같은 크기로 들리게 한다
    level = envelope(x, 0.25)
    level[: SR // 8] = level[SR // 8]  # 맨 앞은 창이 덜 차서 값이 작다
    level[-SR // 8 :] = level[-SR // 8]
    note = x * np.minimum(0.11 / level, 0.11 / np.median(level) * 2.5)
    fade = int(0.01 * SR)
    note[:fade] *= np.linspace(0, 1, fade)
    note[-SR // 10 :] *= np.linspace(1, 0, SR // 10)
    at = int(i * SLOT * SR)
    sprite[at : at + len(note)] = note

peak = np.abs(sprite).max()
ffmpeg(["-f", "f32le", "-ac", "1", "-ar", str(SR), "-i", "-", "-b:a", "128k", str(OUT)], np.clip(sprite, -1, 1).astype(np.float32).tobytes())
print(OUT, f"{len(sprite) / SR:.0f}s peak {peak:.2f}")
