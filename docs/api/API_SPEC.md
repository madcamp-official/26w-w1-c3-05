# 눈치 보는 오케스트라 API 명세서

**현재 버전: v1.3** · 2027/01/01 · 작성자 나연우

## 변경 이력

| 버전 | 수정일 | 작성자 | 변경 내용 |
|---|---|---|---|
| v1.3 | 2027/01/01 | 나연우 | 기능명세서 기준으로 판정·점수·게이지·콤보·등급 규칙 통일, EXTRA 제거, 난이도별 게이지 정책 제거, Enum 및 기록 필드 수정 |
| v1.2 | 2027/01/01 | 나연우 | 프론트엔드 및 백엔드 연동 기준 확립, 난이도와 추가 입력 이벤트를 반영한 필드 정의, 요청·응답 타입, DB 매핑 및 검증 예시 추가 |
| v1.1 | 2027/01/01 | 신채훈 | 난이도 필드 및 조회 조건 추가, 점수·정확도·등급 기준 변경, 추가 입력 이벤트 처리, 난이도별 최고 기록과 랭킹 구분 |
| v1.0 | 2027/01/01 | 나연우 | 문서 초안 작성 |

## 개요

게스트 기반 단일 곡 실전 공연을 대상으로 한다. 회원가입과 로그인은 P2로 분리한다.

| ID | Method | 경로 | 용도 | 인증 | 성공 |
|---|---|---|---|---|---|
| 01 | POST | /api/users | 게스트 등록 | 없음 | 201 |
| 02 | GET | /api/users/me | 재접속 사용자 확인 | 필수 | 200 |
| 03 | PATCH | /api/users/me | 닉네임 변경 | 필수 | 200 |
| 04 | POST | /api/records | 실전 결과 저장 | 필수 | 201 또는 200 |
| 05 | GET | /api/records/me | 개인 공연 기록 | 필수 | 200 |
| 06 | GET | /api/records/me/best | 개인 최고 기록 | 필수 | 200 |
| 07 | GET | /api/leaderboard | 난이도별 전체 및 악기별 랭킹 | 없음 | 200 |

## 연동 요약

| API | 요청 타입 | 응답 타입 | 주요 필드 |
|---|---|---|---|
| 01 | `NicknameBody` | `GuestResponse` | user, guest_token, token_type |
| 02 | 없음 | `UserResponse` | user |
| 03 | `NicknameBody` | `UserResponse` | user |
| 04 | `SaveRecordBody` | `SaveRecordResponse` | record, 최고 기록 갱신 여부와 이전 점수 |
| 05 | `RecordsQuery` | `Page<PlayRecord>` | items, page, size, total |
| 06 | `BestQuery` | `BestResponse` | best (기록이 없으면 null) |
| 07 | `LeaderboardQuery` | `Page<RankingItem>` | items, page, size, total |

**v1.3 주요 변경 사항**

- API-04의 `judgments`에는 `PERFECT`, `GREAT`, `GOOD`, `WRONG`, `MISS`만 전송한다. `EXTRA` 및 `extra_hits` 필드는 요청·응답·DB 매핑에서 제거한다.
- 난이도는 악보 및 기록 분류에만 사용하며 인내심 증감량은 모든 난이도에서 동일하게 적용한다.
- 점수는 판정별 기본 점수의 합계로 계산한다. PERFECT 100점, GREAT 80점, GOOD 50점, WRONG·MISS 0점이다.
- 정확도는 `score / (판정된 음표 수 × 100) × 100`으로 계산한다.
- 콤보는 PERFECT·GREAT·GOOD에서 1 증가하고 WRONG·MISS에서 0으로 초기화한다. 콤보 점수 보너스는 없다.
- 등급은 기능명세서 기준 S·A·B·C·D·F를 사용한다.
- 프론트는 실시간 판정과 화면 표시를 담당한다. 결과 저장 성공 후 서버가 반환한 `record`를 최종 결과로 사용한다.

## 공통 규칙

- JSON 필드명은 snake_case를 사용한다. 본문이 있으면 `Content-Type: application/json`을 보낸다. GET에는 본문을 보내지 않는다. 성공 시 아래 객체를 그대로 반환한다.
- 인증은 API-01에서 발급한 게스트 토큰을 `Authorization: Bearer <guest_token>`으로 전달한다. 서버가 토큰으로 사용자를 결정한다. 사용자 ID를 요청 본문으로 받지 않는다. 브라우저는 재접속을 위해 토큰을 보관한다. 초기 버전에서는 별도 갱신 없이 서버 폐기 전까지 유효하다.
- ID는 문자열이며 사용자·공연·기록 ID는 UUID, 시각은 서버가 기록하는 UTC ISO 8601 형식이다. 악기는 `flute`, `violin`, `piano`, `marimba`, 난이도는 `easy`, `normal`, `hard`, 모드는 `PRACTICE`, `LIVE`만 허용한다. API-04는 `LIVE`만 저장한다.
- 정의되지 않은 본문 필드, 필수값 누락, 잘못된 타입은 422로 응답한다. 숫자 필드에 문자열이나 불리언을 허용하지 않는다.
- 닉네임은 앞뒤 공백 제거 및 NFC 정규화 후 한글 완성형, 영문, 숫자, 밑줄로 구성한 2~12자다. 중복을 허용하며 동일인 판단은 user_id로 한다.

- 프론트의 API 타입은 JSON과 같은 필드명을 사용한다. UUID와 UTC 시각은 문자열이다. 응답에 정의된 키를 생략하지 않는다. 값이 없을 때는 명시된 nullable 필드만 null로 반환한다.

### 사용자 및 인증 필드

| 필드 | JSON 타입 | 의미 |
|---|---|---|
| user.user_id | string (UUID) | 닉네임 변경 후에도 유지하는 사용자 ID |
| user.nickname | string | 정규화된 현재 닉네임 |
| user.created_at | string (UTC) | 최초 등록 시각 |
| guest_token | string | API-01에서만 반환하는 토큰 |
| token_type | string | API-01에서만 반환하며 값은 `Bearer` |

## 공통 Enum 정의

| Enum | 허용 값 | 설명 |
|---|---|---|
| `Instrument` | `flute`, `violin`, `piano`, `marimba` | 악기 |
| `Difficulty` | `easy`, `normal`, `hard` | 악보 난이도 |
| `Mode` | `PRACTICE`, `LIVE` | 게임 모드. API-04는 LIVE만 허용 |
| `Judgment` | `PERFECT`, `GREAT`, `GOOD`, `WRONG`, `MISS` | 음표 판정 |
| `Result` | `CLEAR`, `GAME_OVER` | 공연 결과 |
| `Grade` | `S`, `A`, `B`, `C`, `D`, `F` | 최종 등급 |

`EXTRA`는 v1.3에서 제거한다. `JudgmentEvent`도 별도로 사용하지 않고 `Judgment`만 사용한다. 프론트엔드 TypeScript 타입과 백엔드 Python Enum은 위 허용값을 동일하게 유지한다.

## 실패 응답

모든 엔드포인트가 아래 형식을 사용한다. FastAPI 기본 검증 오류도 같은 형식으로 변환한다. field는 잘못된 필드명이며 특정 필드가 없으면 null이다. 프론트는 code로 분기한다.

```json
{
  "error": {
    "code": "INVALID_NICKNAME",
    "message": "닉네임은 한글, 영문, 숫자, 밑줄로 2~12자까지 입력해 주세요.",
    "field": "nickname"
  }
}
```

| HTTP | code | 발생 조건 | 프론트 처리 |
|---|---|---|---|
| 400 | INVALID_JSON | JSON 구문 오류 | 요청 직렬화 확인 |
| 401 | TOKEN_REQUIRED | 인증 헤더 누락 | 게스트 등록 안내 |
| 401 | INVALID_TOKEN | 잘못되거나 폐기된 토큰 | 무효 토큰 제거 후 재등록 안내. 이전 기록을 새 사용자에게 자동 귀속하지 않음 |
| 415 | UNSUPPORTED_MEDIA_TYPE | 본문 형식이 JSON이 아님 | Content-Type 수정 |
| 422 | VALIDATION_ERROR | 필수값·타입·허용 필드 오류 | field에 해당하는 값 확인 |
| 500 | INTERNAL_ERROR | 예상하지 못한 서버 오류 | 입력과 결과 유지, 재시도 안내 |
| 503 | SERVICE_UNAVAILABLE | 일시적인 저장소 장애 | 잠시 후 재시도 |

네트워크 단절이나 시간 초과는 HTTP 응답이 없는 상태다. 저장 성공으로 표시하지 않는다. API-04는 동일한 요청으로 재시도하고, API-01은 중복 게스트 생성을 피하기 위해 자동 재시도하지 않는다. 인증 오류 외에는 토큰을 지우지 않는다.

## API-01 게스트 생성

`POST /api/users`

최초 등록 시 호출한다. guest_token은 이 응답에서만 반환하며 예시 문자열은 실제 토큰으로 교체한다. 성공 후 악기 선택으로 이동한다.

**Request Body**

```json
{
  "nickname": "연우"
}
```

**Response Body · 201**

```json
{
  "user": {
    "user_id": "7f5a414b-508f-4653-9814-202b82fc2cbe",
    "nickname": "연우",
    "created_at": "2027-01-01T01:00:00Z"
  },
  "guest_token": "<발급된 토큰>",
  "token_type": "Bearer"
}
```

**실패 처리**

- 422 `INVALID_NICKNAME` — 공통 닉네임 규칙 위반. 입력값을 유지하고 해당 필드 아래에 오류를 표시한다.

## API-02 현재 사용자 조회

`GET /api/users/me`

재접속 시 저장한 토큰으로 호출한다. 성공하면 등록 화면을 건너뛴다. 기록이 필요할 때 API-05 또는 API-06을 호출한다.

**Request Body** 없음

**Response Body · 200**

```json
{
  "user": {
    "user_id": "7f5a414b-508f-4653-9814-202b82fc2cbe",
    "nickname": "연우",
    "created_at": "2027-01-01T01:00:00Z"
  }
}
```

**실패 처리**

- 401 `TOKEN_REQUIRED` 또는 `INVALID_TOKEN` — 등록 화면으로 이동한다. 서버 장애 시 등록 화면으로 강제 이동하지 않는다.

## API-03 닉네임 변경

`PATCH /api/users/me`

사용자 ID, 토큰, 가입 시각과 공연 기록은 유지한다. 기존과 같은 이름도 200을 반환한다. 공개 랭킹은 현재 닉네임을 표시한다.

**Request Body**

```json
{
  "nickname": "연우_01"
}
```

**Response Body · 200**

```json
{
  "user": {
    "user_id": "7f5a414b-508f-4653-9814-202b82fc2cbe",
    "nickname": "연우_01",
    "created_at": "2027-01-01T01:00:00Z"
  }
}
```

**실패 처리**

- 422 `INVALID_NICKNAME` — 공통 닉네임 규칙 위반. 입력값을 유지하고 해당 필드 아래에 오류를 표시한다.
- 401 — 기존 닉네임 변경을 취소하고 공통 인증 오류를 처리한다.

## API-04 실전 공연 결과 저장

`POST /api/records`

실전이 끝날 때 한 번 호출한다. 연습과 중도 나가기는 저장하지 않는다. 다음 예시는 **설명용 10음표 악보**를 가정하며 실제 음표 수는 배포한 악보에서 읽는다.

| 필드 | 타입 | 필수 조건 |
|---|---|---|
| play_id | UUID 문자열 | 프론트에서 실전 시작마다 새로 생성한다. 재도전은 새 ID, 통신 재시도는 기존 ID를 쓴다. |
| mode | 문자열 | LIVE만 허용 |
| instrument | 문자열 | 공통 악기 값 중 하나 |
| difficulty | 문자열 | 공통 난이도 값 중 하나 |
| chart_id | 문자열 | 서버에 등록된 악보 버전. 난이도별 chart_id와 전체 음표 수를 서버 메타데이터로 관리한다. |
| judgments | 문자열 배열 | 실제 판정된 음표의 결과를 발생 순서대로 담는다. 허용값은 PERFECT, GREAT, GOOD, WRONG, MISS다. 미입력은 MISS로 포함하며 게임 오버 이후 판정되지 않은 음표는 제외한다. |

위 6개 필드는 모두 필수다. 프론트는 점수, 정확도, 등급, 콤보, 게이지, 클리어 여부를 제출하지 않는다. 서버가 악보 메타데이터와 judgments를 기준으로 계산한다.

**Request Body**

```json
{
  "play_id": "d17493c6-f61a-4c58-a618-0bd933822071",
  "mode": "LIVE",
  "instrument": "violin",
  "difficulty": "normal",
  "chart_id": "canon-normal-v1",
  "judgments": [
    "PERFECT",
    "PERFECT",
    "PERFECT",
    "PERFECT",
    "PERFECT",
    "GREAT",
    "GOOD",
    "WRONG",
    "PERFECT",
    "GREAT"
  ]
}
```

**Response Body · 최초 저장 201 / 동일 요청 재시도 200**

```json
{
  "record": {
    "record_id": "c727285f-87ed-4819-92d6-5530e2fc39eb",
    "play_id": "d17493c6-f61a-4c58-a618-0bd933822071",
    "instrument": "violin",
    "difficulty": "normal",
    "chart_id": "canon-normal-v1",
    "result": "CLEAR",
    "score": 810,
    "accuracy": 81.0,
    "grade": "B",
    "max_combo": 9,
    "final_gauge": 76,
    "counts": {
      "PERFECT": 6,
      "GREAT": 2,
      "GOOD": 1,
      "WRONG": 1,
      "MISS": 0
    },
    "played_at": "2027-01-01T01:10:00Z"
  },
  "is_new_best": true,
  "is_new_instrument_best": true,
  "previous_best_score": null,
  "previous_instrument_best_score": null
}
```

**실패 처리**

- 409 `PLAY_ID_CONFLICT` — 같은 사용자가 같은 play_id로 다른 내용을 제출했다. 자동 재시도를 멈추고 기존 기록을 확인한다.
- 422 `INVALID_MODE` / `INVALID_INSTRUMENT` / `INVALID_DIFFICULTY` / `INVALID_CHART` — 실전 외 모드, 미지원 악기, 미지원 난이도, 등록되지 않았거나 악기·난이도와 맞지 않는 악보.
- 422 `INVALID_JUDGMENTS` — 빈 배열, 알 수 없는 판정값, 악보의 전체 음표 수를 초과한 판정, 게임 오버 이후의 추가 판정, 곡 종료 조건을 충족하지 못한 기록. 저장하지 않고 결과 화면에 검증 실패를 표시한다.
- 401, 500, 503 및 통신 실패 시 결과를 화면에 유지한다. 성공 확인 전에는 최고 기록 갱신을 표시하지 않는다.

### 공연 기록 필드 · PlayRecord

API-04의 `record`, API-05의 `items[]`, API-06의 `best`가 같은 구조를 사용한다. API-06에서 조회할 클리어 기록이 없을 때만 best가 null이다.

| 필드 | JSON 타입 | 값과 의미 |
|---|---|---|
| record_id | string (UUID) | 서버에서 부여한 저장 기록 ID |
| play_id | string (UUID) | 클라이언트가 공연 시작 시 생성한 ID |
| instrument | string | flute, violin, piano, marimba |
| difficulty | string | easy, normal, hard |
| chart_id | string | 검증에 사용한 악보 버전 |
| result | string | CLEAR 또는 GAME_OVER |
| score | integer | 판정별 기본 점수 합계. 0 이상이며 악보 전체 음표 수 × 100 이하 |
| accuracy | number | 0~100. 판정된 음표 기준 백분율이며 소수점 이하 최대 2자리 |
| grade | string | S, A, B, C, D, F |
| max_combo | integer | PERFECT·GREAT·GOOD의 연속 횟수 최댓값. WRONG과 MISS는 콤보를 0으로 초기화 |
| final_gauge | integer | 종료 시 인내심. 게임 오버는 0, 클리어는 1~100 |
| counts | object | PERFECT, GREAT, GOOD, WRONG, MISS 키를 모두 포함한다. 각 값은 0 이상의 정수 |

| played_at | string (UTC) | 서버의 최초 저장 시각 |

### 최고 기록 비교 필드 · API-04 응답 최상위

| 필드 | JSON 타입 | 비교 범위 |
|---|---|---|
| is_new_best | boolean | 같은 난이도 전체 악기에서 개인 최고 기록 갱신 |
| is_new_instrument_best | boolean | 같은 난이도와 악기에서 개인 최고 기록 갱신 |
| previous_best_score | integer 또는 null | 같은 난이도의 종전 개인 최고 점수 |
| previous_instrument_best_score | integer 또는 null | 같은 난이도와 악기의 종전 개인 최고 점수 |

### 중복 방지와 최고 기록

- DB에서 (user_id, play_id)를 유일하게 유지한다. 기록 삽입과 최고 기록 비교는 한 트랜잭션에서 처리한다.
- 최초 저장은 201이다. 같은 사용자가 같은 play_id와 같은 필드값으로 재요청하면 200과 최초 성공 본문을 그대로 반환한다. JSON 키 순서는 무시하고 판정 배열의 순서는 유지한다. 재시도 시 최고 기록 여부를 다시 계산하지 않는다.
- 최고 기록은 같은 난이도 안에서만 비교한다. 해당 난이도의 전체 악기와 해당 악기 각각에서 첫 클리어는 최고 기록 갱신이다. 이전 클리어가 없으면 이전 점수는 null이다. 게임 오버의 갱신 플래그는 모두 false이며 이전 점수는 그대로 반환한다.
- record의 counts는 5개 판정별 횟수, played_at은 최초 저장 시각이다. API-05와 API-06에서도 같은 record 구조를 사용한다.

### 계산 규칙

모든 난이도에 동일한 판정별 점수·게이지·콤보 정책을 적용한다. 난이도는 악보 및 기록 분류에만 사용한다.

| 판정 | 점수 | 게이지 변화 | 콤보 |
|---|---:|---:|---|
| PERFECT | 100 | +2 | +1 |
| GREAT | 80 | +1 | +1 |
| GOOD | 50 | 0 | +1 |
| WRONG | 0 | -8 | 0으로 초기화 |
| MISS | 0 | -10 | 0으로 초기화 |

1. 인내심 게이지는 70에서 시작한다. 각 판정 직후 게이지 변화량을 적용하고 0~100 범위로 제한한다. 게이지가 0이 되는 즉시 `GAME_OVER`이며 이후 판정은 처리하지 않는다. 마지막 음표까지 게이지가 1 이상이면 `CLEAR`다.
2. `score`는 judgments에 포함된 판정별 기본 점수의 합계다. PERFECT 100점, GREAT 80점, GOOD 50점, WRONG·MISS 0점으로 계산한다. 콤보 및 남은 게이지에 따른 점수 보너스는 없다.
3. `accuracy`는 `score / (judged_count × 100) × 100`으로 계산한다. `judged_count`는 게임 오버 시 실제 판정이 완료된 음표 수이며, 클리어 시 악보 전체 음표 수다. 소수점 셋째 자리에서 반올림해 소수점 이하 두 자리까지 반환한다.
4. 등급 Enum은 기능명세서에 따라 S, A, B, C, D, F를 사용한다. 점수 구간은 기존 API 초안의 기준을 이어받아 정확도 기준 S ≥ 95, A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, F < 60으로 적용한다. 게임 오버도 등급을 산출하며 클리어 여부는 `result`로 구분한다.
5. 콤보는 PERFECT·GREAT·GOOD에서 1씩 증가한다. WRONG 또는 MISS가 발생하면 현재 콤보를 0으로 초기화한다. `max_combo`는 플레이 중 기록한 현재 콤보의 최댓값이다. 콤보에 따른 점수 배율이나 추가 점수는 적용하지 않는다.
6. `final_gauge`는 공연 종료 시 게이지를 정수로 반올림한 값이다. `GAME_OVER`는 0이며 `CLEAR`는 1~100이다.
7. 예시의 10음표 중 PERFECT 6회, GREAT 2회, GOOD 1회, WRONG 1회라면 점수는 `6×100 + 2×80 + 1×50 = 810`, 정확도는 `810 / (10×100) × 100 = 81.0%`, 등급은 B다. 게이지는 `70 + (6×2) + (2×1) - 8 = 76`이며, 최대 콤보는 연속 성공 구간에 따라 계산한다.
8. 게임 오버 시 점수와 정확도는 실제로 판정된 음표까지만 계산한다. 아직 판정되지 않은 나머지 음표는 MISS로 임의 추가하지 않는다.

서버는 전달받은 판정 순서로 점수·게이지·콤보를 재계산한다. 원본 키 입력 시각은 전달받지 않으므로 클라이언트가 보고한 개별 판정의 시간적 진위까지 검증하지는 않는다.

## 조회 쿼리 공통 규칙

| 파라미터 | 적용 API | 기본값 | 허용값 |
|---|---|---|---|
| difficulty | 05, 06, 07 | 05는 생략 시 전체. 06, 07은 필수 | 공통 난이도 값 3종 |
| instrument | 05, 06, 07 | 생략 시 전체 | 공통 악기 값 4종. all 또는 빈 문자열은 허용하지 않음 |
| page | 05, 07 | 1 | 1 이상의 정수 |
| size | 05, 07 | 20 | 1~100의 정수 |

page와 size는 요청한 페이지 번호와 페이지 크기다. total은 필터 적용 후 전체 항목 수다. 요청한 페이지에 데이터가 없으면 200과 빈 items를 반환하고 total은 유지한다.

## API-05 개인 플레이 기록

`GET /api/records/me?page=1&size=20`

클리어와 게임 오버를 모두 포함한다. played_at 내림차순, 같은 시각이면 record_id 오름차순이다. difficulty와 instrument로 필터링할 수 있다.

**Request Body** 없음

**Response Body · 200**

```json
{
  "items": [
    {
      "record_id": "c727285f-87ed-4819-92d6-5530e2fc39eb",
      "play_id": "d17493c6-f61a-4c58-a618-0bd933822071",
      "instrument": "violin",
      "difficulty": "normal",
      "chart_id": "canon-normal-v1",
      "result": "CLEAR",
      "score": 810,
      "accuracy": 81.0,
      "grade": "B",
      "max_combo": 9,
      "final_gauge": 76,
      "counts": {
        "PERFECT": 6,
        "GREAT": 2,
        "GOOD": 1,
        "WRONG": 1,
        "MISS": 0
      },
      "played_at": "2027-01-01T01:10:00Z"
    }
  ],
  "page": 1,
  "size": 20,
  "total": 1
}
```

**실패 처리**

- 422 `INVALID_DIFFICULTY` — 난이도 값을 확인한다.
- 422 `INVALID_INSTRUMENT` — 악기 필터를 확인한다.
- 422 `INVALID_PAGINATION` — page와 size를 허용 범위로 수정한다.
- 401 — 공통 인증 오류를 처리한다.

## API-06 개인 최고 기록

`GET /api/records/me/best?difficulty=normal&instrument=violin`

해당 난이도와 악기의 클리어 기록 중 가장 높은 한 건을 반환한다. instrument를 생략하면 같은 난이도에서 전체 악기를 비교한다. 클리어 기록이 없는 경우에도 200과 `{"best": null}`을 반환한다. 화면에는 “아직 클리어 기록이 없어요”를 표시한다.

**Request Body** 없음

**Response Body · 200**

```json
{
  "best": {
    "record_id": "c727285f-87ed-4819-92d6-5530e2fc39eb",
    "play_id": "d17493c6-f61a-4c58-a618-0bd933822071",
    "instrument": "violin",
    "difficulty": "normal",
    "chart_id": "canon-normal-v1",
    "result": "CLEAR",
    "score": 810,
    "accuracy": 81.0,
    "grade": "B",
    "max_combo": 9,
    "final_gauge": 76,
    "counts": {
      "PERFECT": 6,
      "GREAT": 2,
      "GOOD": 1,
      "WRONG": 1,
      "MISS": 0
    },
    "played_at": "2027-01-01T01:10:00Z"
  }
}
```

**실패 처리**

- 422 `INVALID_DIFFICULTY` — 난이도 값을 확인한다.
- 422 `INVALID_INSTRUMENT` — 악기 필터를 확인한다.
- 401 — 공통 인증 오류를 처리한다.

## API-07 난이도별 전체 및 악기별 랭킹

`GET /api/leaderboard?difficulty=normal&instrument=violin&page=1&size=20`

전체 악기 조회는 `GET /api/leaderboard?difficulty=normal`처럼 instrument를 생략한다. 클리어 기록에 난이도와 악기 필터를 먼저 적용한 뒤 사용자별 최고 기록 한 건을 선택하고, 전체 순위를 매긴 뒤 페이지를 나눈다. 게스트도 포함하며 공개 응답에는 토큰과 내부 사용자 ID를 넣지 않는다.

| RankingItem 필드 | 타입 | 내용 |
|---|---|---|
| rank | integer | 페이지 전체에 걸쳐 1부터 시작하는 순위 |
| nickname | string | 현재 닉네임 |
| instrument, difficulty | 각각 string | 기록의 악기와 난이도 |
| score, max_combo | 각각 integer | 최종 점수와 최대 콤보 |
| accuracy | number | 판정된 음표 기준 백분율 |
| played_at | string (UTC) | 기록 저장 시각 |

**Request Body** 없음

**Response Body · 200**

```json
{
  "items": [
    {
      "rank": 1,
      "nickname": "연우",
      "instrument": "violin",
      "difficulty": "normal",
      "score": 810,
      "accuracy": 81.0,
      "max_combo": 9,
      "played_at": "2027-01-01T01:10:00Z"
    }
  ],
  "page": 1,
  "size": 20,
  "total": 1
}
```

**실패 처리**

- 422 `INVALID_DIFFICULTY` — 난이도 값을 확인한다.
- 422 `INVALID_INSTRUMENT` — 악기 필터를 확인한다.
- 422 `INVALID_PAGINATION` — page와 size를 허용 범위로 수정한다.

### 순위와 최고 기록의 공통 비교 순서

1. 점수가 높은 기록
2. 정확도가 높은 기록
3. 서버에 먼저 저장된 기록(played_at 오름차순)
4. 세 값까지 같으면 record_id의 문자열 오름차순

공동 순위 없이 1부터 연속으로 부여한다. 2페이지의 첫 순위는 size가 20이면 21이다. 같은 닉네임을 쓰는 다른 사용자의 기록은 각각 표시한다.


## 부록 A. 프론트엔드 TypeScript 타입

```ts
export type UUID = string;
export type UtcTime = string;
export type Instrument = 'flute' | 'violin' | 'piano' | 'marimba';
export type Judgment = 'PERFECT' | 'GREAT' | 'GOOD' | 'WRONG' | 'MISS';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type Mode = 'PRACTICE' | 'LIVE';
export type Result = 'CLEAR' | 'GAME_OVER';
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export type NicknameBody = { nickname: string };
export type User = {
  user_id: UUID;
  nickname: string;
  created_at: UtcTime;
};
export type UserResponse = { user: User };
export type GuestResponse = UserResponse & {
  guest_token: string;
  token_type: 'Bearer';
};

export type SaveRecordBody = {
  play_id: UUID;
  mode: Mode;
  instrument: Instrument;
  difficulty: Difficulty;
  chart_id: string;
  judgments: Judgment[];
};

export type PlayRecord = {
  record_id: UUID;
  play_id: UUID;
  instrument: Instrument;
  difficulty: Difficulty;
  chart_id: string;
  result: Result;
  score: number;
  accuracy: number;
  grade: Grade;
  max_combo: number;
  final_gauge: number;
  counts: Record<Judgment, number>;
  played_at: UtcTime;
};

export type SaveRecordResponse = {
  record: PlayRecord;
  is_new_best: boolean;
  is_new_instrument_best: boolean;
  previous_best_score: number | null;
  previous_instrument_best_score: number | null;
};

export type Pagination = { page?: number; size?: number };
export type RecordsQuery = Pagination & { difficulty?: Difficulty; instrument?: Instrument };
export type BestQuery = { difficulty: Difficulty; instrument?: Instrument };
export type LeaderboardQuery = BestQuery & Pagination;
export type Page<T> = { items: T[]; page: number; size: number; total: number };
export type BestResponse = { best: PlayRecord | null };
export type RankingItem = Pick<PlayRecord, 'instrument' | 'difficulty' | 'max_combo' | 'score' | 'accuracy' | 'played_at'> & {
  rank: number;
  nickname: string;
};
export type ErrorResponse = {
  error: { code: string; message: string; field: string | null };
};
```

## 부록 B. DB와 API 필드 매핑

| DB 필드 | JSON 필드 | 처리 |
|---|---|---|
| Users.id | user.user_id | 서버가 발급한 사용자 UUID |
| Users.token_hash | guest_token | 등록 시에만 원본 토큰 반환. 해시 값은 비공개 |
| PlayRecords.id | record_id | 서버가 최초 저장 시 발급 |
| PlayRecords.play_id | play_id | 프론트가 실전 시작 시 발급. 재시도 시 유지, 재도전 시 새로 발급 |
| is_cleared | result | true는 CLEAR, false는 GAME_OVER |
| remaining_gauge | final_gauge | 종료 시 인내심 0~100 |
| perfect_count 등 5개 열 | counts | 대문자 판정 키 5개를 0회까지 모두 반환 |
| judgments | judgments | 요청의 판정 순서 보관. 응답에는 집계값만 포함 |
| best_snapshot | 기록 저장 응답의 갱신 여부와 이전 점수 4개 | 같은 요청을 재전송해도 최초 결과 유지 |
| difficulty | difficulty | 기존 PlayRecords에 추가할 열. 저장 필수. 조회 조건은 API별로 다르며 값은 easy, normal, hard |

| score | score | 판정별 기본 점수 합계 저장 |
| accuracy | accuracy | 판정된 음표 기준 백분율 저장. DB에 보관하면 DECIMAL(5,2) 사용 |

그 외 같은 이름의 필드는 그대로 매핑한다. 기존 DB에 난이도가 없는 경우 과거 기록의 난이도 매핑을 확인한 후 필수 제약을 적용한다. 최고 기록과 랭킹은 난이도별로 조회한다.
