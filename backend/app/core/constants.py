"""Shared enum-like values defined by docs/api/API_SPEC.md."""

from enum import StrEnum
from typing import Literal


class Instrument(StrEnum):
    FLUTE = "flute"
    VIOLIN = "violin"
    PIANO = "piano"
    MARIMBA = "marimba"
    TIMPANI = "timpani"
    PERCUSSION = "percussion"


class Difficulty(StrEnum):
    EASY = "easy"
    NORMAL = "normal"
    HARD = "hard"


class Judgment(StrEnum):
    PERFECT = "PERFECT"
    GREAT = "GREAT"
    GOOD = "GOOD"
    WRONG = "WRONG"
    MISS = "MISS"


JudgmentEvent = Judgment | Literal["EXTRA"]


class Mode(StrEnum):
    PRACTICE = "PRACTICE"
    LIVE = "LIVE"


class GameResult(StrEnum):
    CLEAR = "CLEAR"
    GAME_OVER = "GAME_OVER"


class Grade(StrEnum):
    S = "S"
    A = "A"
    B = "B"
    C = "C"
    D = "D"
    F = "F"
