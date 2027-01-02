"""연주가 끝난 뒤의 박수·함성 소리를 만든다. 원본은 모두 CC0이고 출처는 public/audio/applause/SOURCE.md에 있다.

    python3 scripts/make_applause.py   # ffmpeg가 있어야 한다
"""

import subprocess
import tempfile
import urllib.request
from pathlib import Path

COMMIT = "813cc8a"
BASE = f"https://raw.githubusercontent.com/Robj1925/free-sfx-library/{COMMIT}/sounds"
OUT = Path(__file__).resolve().parent.parent / "public" / "audio" / "applause"

SOURCES = {
    "big": "sfx-kit/celebration/celebration-applause-big.wav",
    "small": "sfx-kit/celebration/celebration-applause-small.wav",
    "cheer": "soundkit/sfx/stadium-crowd-applause.wav",
    "claps": "soundkit/sfx/crowd-clapping.wav",
}


def ffmpeg(inputs, graph, out):
    args = ["ffmpeg", "-v", "error", "-y"]
    for path in inputs:
        args += ["-i", str(path)]
    args += ["-filter_complex", graph, "-map", "[out]", "-ar", "44100", "-b:a", "128k", str(out)]
    subprocess.run(args, check=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        src = {}
        for name, path in SOURCES.items():
            src[name] = Path(tmp) / f"{name}.wav"
            urllib.request.urlretrieve(f"{BASE}/{path}", src[name])

        # 큰 박수: 앞부분의 치는 구간을 겹쳐 이어 길게 만들고, 끝에서 천천히 줄인다
        ffmpeg(
            [src["big"], src["big"], src["big"]],
            "[0]atrim=0:3.7[a];[1]atrim=0.6:3.7,asetpts=N/SR/TB[b];[2]atrim=0.9:4.5,asetpts=N/SR/TB[c];"
            "[a][b]acrossfade=d=0.7[ab];[ab][c]acrossfade=d=0.7,afade=in:d=0.25,afade=out:st=5.5:d=2.5:curve=qsin,"
            "loudnorm=I=-18:TP=-2[out]",
            OUT / "big.mp3",
        )
        # 작은 박수: 몇 명이 치다가 금방 잦아든다
        ffmpeg(
            [src["small"], src["small"]],
            "[0]atrim=0:2.5[a];[1]atrim=0.4:2.9,asetpts=N/SR/TB[b];[a][b]acrossfade=d=0.6,"
            "afade=in:d=0.2,afade=out:st=2.8:d=1.6,loudnorm=I=-22:TP=-2[out]",
            OUT / "small.mp3",
        )
        # 함성과 휘파람
        ffmpeg(
            [src["cheer"], src["cheer"]],
            "[1]atrim=0.8:4.6,asetpts=N/SR/TB[b];[0][b]acrossfade=d=1,"
            "afade=in:d=0.6,afade=out:st=5.5:d=2.8:curve=qsin,loudnorm=I=-18:TP=-2[out]",
            OUT / "cheer.mp3",
        )
        # 초라한 박수 한 번. 빈 홀에 울리는 느낌을 조금 준다
        ffmpeg(
            [src["claps"]],
            "[0]atrim=3.975:4.24,asetpts=N/SR/TB,afade=out:st=0.18:d=0.085,apad=pad_dur=0.6,"
            "aecho=0.9:0.8:47|89|143:0.22|0.14|0.08,volume=7dB[out]",
            OUT / "clap.mp3",
        )


if __name__ == "__main__":
    main()
