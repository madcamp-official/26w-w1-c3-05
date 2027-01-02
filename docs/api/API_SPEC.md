# MADchestra API 명세서

**현재 버전: v2.2** · 2027/01/02 · 작성자 나연우, 신채훈

## 변경 이력

| 버전 | 수정일 | 작성자 | 변경 내용 |
|---|---|---|---|
| v2.2 | 2027/01/02 | 개발팀 | 악기에 `timpani`, `percussion` 추가, 캐논 악보 12개 등록, 회원 실전 결과 저장을 프론트와 연동 |
| v2.1 | 2027/01/02 | 개발팀 | #32 검토안과 #37 구현을 통합. S~F 등급, 난이도 공통 인내심, 순서 있는 EXTRA 이벤트, 모든 곡 기본 조회 확정 |
| v2.0 | 2027/01/02 | 신채훈 | 회원가입·로그인 추가, 곡·악보 테이블과 곡 목록 조회 추가, 닉네임 중복 금지, 점수를 기능명세서 기준 100,000점으로 변경, 곡(`song_id`)·악기·난이도별 최고 기록과 MAX COMBO·PERFECT PLAY 추가, `extra_hits` 다시 추가 |
| v1.3 | 2027/01/01 | 나연우 | 기능명세서 기준으로 판정·점수·게이지·콤보·등급 규칙 통일, EXTRA 제거, 난이도별 게이지 정책 제거, Enum 및 기록 필드 수정 |
| v1.2 | 2027/01/01 | 나연우 | 프론트엔드 및 백엔드 연동 기준 확립, 난이도와 추가 입력 이벤트를 반영한 필드 정의, 요청·응답 타입, DB 매핑 및 검증 예시 추가 |
| v1.1 | 2027/01/01 | 신채훈 | 난이도 필드 및 조회 조건 추가, 점수·정확도·등급 기준 변경, 추가 입력 이벤트 처리, 난이도별 최고 기록과 랭킹 구분 |
| v1.0 | 2027/01/01 | 나연우 | 문서 초안 작성 |

## 개요

실전 공연 기록과 랭킹을 다룬다. 시작 화면의 게스트는 계정 없이 플레이하고 공개 랭킹을 조회할 수 있다. 연주를 마친 뒤 결과 창에서 로그인하거나 가입하면 그 연주를 회원 기록으로 저장한다. 공개 랭킹은 회원 계정만 대상이다. 회원은 로그인해 어느 기기에서든 자기 최고 기록을 조회할 수 있다. 기획 곡은 `canon`이다. 바이올린·플루트·팀파니·큰북심벌즈의 난이도별 악보를 `backend/app/data/catalog.json`으로 등록한다. 회원이 실전 공연을 마치면 프론트가 API-04로 결과를 저장한다.

| ID | Method | 경로 | 용도 | 인증 | 성공 |
|---|---|---|---|---|---|
| 01 | POST | /api/users | 게스트 등록 | 없음 | 201 |
| 02 | GET | /api/users/me | 재접속 사용자 확인 | 필수 | 200 |
| 03 | PATCH | /api/users/me | 닉네임 변경 | 필수 | 200 |
| 04 | POST | /api/records | 실전 결과 저장 | 필수 | 201 또는 200 |
| 05 | GET | /api/records/me | 개인 공연 기록 | 필수 | 200 |
| 06 | GET | /api/records/me/best | 개인 최고 기록 | 필수 | 200 |
| 07 | GET | /api/leaderboard | 난이도별 전체 및 악기별 랭킹 | 없음 | 200 |
| 08 | POST | /api/auth/signup | 회원가입 (게스트 전환 포함) | 선택 | 201 |
| 09 | POST | /api/auth/login | 로그인 | 없음 | 200 |
| 10 | POST | /api/auth/logout | 로그아웃 | 필수 | 204 |
| 11 | GET | /api/records/me/bests | 곡·악기·난이도별 내 최고 기록 | 필수 | 200 |
| 12 | GET | /api/songs | 곡과 악보 목록 | 없음 | 200 |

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
| 08 | `SignupBody` | `AuthResponse` | user, access_token, token_type |
| 09 | `LoginBody` | `AuthResponse` | user, access_token, token_type |
| 10 | 없음 | 없음 | 본문 없음 |
| 11 | `BestsQuery` | `BestsResponse` | items |
| 12 | 없음 | `SongsResponse` | items |

**v2.1 주요 변경 사항**

- 닉네임은 중복할 수 없다. 이미 쓰는 닉네임은 409 `NICKNAME_TAKEN`을 반환한다.
- 곡과 악보 목록 조회(API-12)를 추가한다.
- 회원가입·로그인(API-08~10)과 곡·악기·난이도별 최고 기록 조회(API-11)를 추가한다.
- 점수는 기능명세서 기준 100,000점 만점이다. 정확도는 `score / 1000`이다.
- API-04는 `judgments`에 `EXTRA`를 발생 순서대로 포함한다. 서버가 `extra_hits`를 집계하며 별도 요청 필드는 받지 않는다.
- `PlayRecord`에 `song_id`, `extra_hits`, `is_max_combo`, `is_perfect_play`를 추가한다.
- API-01~07의 기존 경로와 필드 이름은 그대로다. 추가한 조회 파라미터 `song_id`는 생략할 수 있다.

**확정 정책**

- 등급은 S/A/B/C/D/F이며 기준 점수는 각각 95,000/90,000/80,000/70,000/60,000/60,000 미만이다.
- 모든 난이도에 동일한 인내심 변화를 적용한다. EXTRA는 인내심만 2 감소시키고 점수와 콤보에 영향을 주지 않는다.
- 곡 조회 파라미터 `song_id`를 생략하면 모든 곡에서 조회한다. 현재 구현을 유지한다.

## 공통 규칙

- JSON 필드명은 snake_case를 사용한다. 본문이 있으면 `Content-Type: application/json`을 보낸다. GET에는 본문을 보내지 않는다. 성공 시 아래 객체를 그대로 반환한다.
- 인증은 API-01의 `guest_token` 또는 API-08·09의 `access_token`을 `Authorization: Bearer <token>`으로 전달한다. 서버가 토큰으로 사용자를 결정한다. 사용자 ID를 요청 본문으로 받지 않는다. 브라우저는 재접속을 위해 토큰을 보관한다. 게스트 토큰은 서버 폐기 전까지, 회원 토큰은 발급 후 30일 동안 유효하다. 게스트와 회원이 쓸 수 있는 API는 같다.
- ID는 문자열이며 사용자·공연·기록 ID는 UUID, 시각은 서버가 기록하는 UTC ISO 8601 형식이다. 악기는 `flute`, `violin`, `piano`, `marimba`, `timpani`, `percussion`, 난이도는 `easy`, `normal`, `hard`, 모드는 `PRACTICE`, `LIVE`만 허용한다. API-04는 `LIVE`만 저장한다.
- 정의되지 않은 본문 필드, 필수값 누락, 잘못된 타입은 422로 응답한다. 숫자 필드에 문자열이나 불리언을 허용하지 않는다.
- 닉네임은 앞뒤 공백 제거 및 NFC 정규화 후 한글 완성형, 영문, 숫자, 밑줄로 구성한 2~12자다. 게스트와 회원을 통틀어 중복할 수 없고, 영문 대소문자만 다른 것도 중복으로 본다. 동일인 판단은 user_id로 한다.

- 프론트의 API 타입은 JSON과 같은 필드명을 사용한다. UUID와 UTC 시각은 문자열이다. 응답에 정의된 키를 생략하지 않는다. 값이 없을 때는 명시된 nullable 필드만 null로 반환한다.

### 사용자 및 인증 필드

| 필드 | JSON 타입 | 의미 |
|---|---|---|
| user.user_id | string (UUID) | 닉네임 변경 후에도 유지하는 사용자 ID |
| user.nickname | string | 정규화된 현재 닉네임 |
| user.created_at | string (UTC) | 최초 등록 시각 |
| user.account_type | string | `GUEST` 또는 `MEMBER` |
| user.login_id | string 또는 null | 회원의 로그인 ID. 게스트는 null. 본인에게만 반환한다 |
| guest_token | string | API-01에서만 반환하는 토큰 |
| access_token | string | API-08·09에서만 반환하는 회원 토큰 |
| token_type | string | API-01·08·09에서 반환하며 값은 `Bearer` |

## 공통 Enum 정의

| Enum | 허용 값 | 설명 |
|---|---|---|
| `Instrument` | `flute`, `violin`, `piano`, `marimba`, `timpani`, `percussion` | 악기 |
| `Difficulty` | `easy`, `normal`, `hard` | 악보 난이도 |
| `Mode` | `PRACTICE`, `LIVE` | 게임 모드. API-04는 LIVE만 허용 |
| `Judgment` | `PERFECT`, `GREAT`, `GOOD`, `WRONG`, `MISS` | 음표 판정 |
| `JudgmentEvent` | Judgment 또는 `EXTRA` | 발생 순서대로 전송할 이벤트 |
| `Result` | `CLEAR`, `GAME_OVER` | 공연 결과 |
| `Grade` | `S`, `A`, `B`, `C`, `D`, `F` | 최종 등급 |
| `AccountType` | `GUEST`, `MEMBER` | 사용자 종류 |

`EXTRA`는 연주할 음표가 없을 때의 추가 입력이다. 실제 음표 판정에는 포함되지 않으므로 `counts`에는 다섯 Judgment만 둔다. 프론트와 백엔드는 동일한 JudgmentEvent 계약을 사용한다.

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

기존 클라이언트와 게스트 계정 전환을 위해 유지하는 API다. 새 시작 화면의 게스트 모드는 이 API를 호출하지 않는다. 기존 게스트 토큰으로 저장된 개인 기록은 게스트 상태에서는 공개 랭킹에서 제외된다. guest_token은 이 응답에서만 반환한다.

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
    "created_at": "2027-01-01T01:00:00Z",
    "account_type": "GUEST",
    "login_id": null
  },
  "guest_token": "<발급된 토큰>",
  "token_type": "Bearer"
}
```

**실패 처리**

- 422 `INVALID_NICKNAME` — 공통 닉네임 규칙 위반. 입력값을 유지하고 해당 필드 아래에 오류를 표시한다.
- 409 `NICKNAME_TAKEN` — 이미 쓰는 닉네임이다. 입력값을 유지하고 다른 닉네임을 안내한다.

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
    "created_at": "2027-01-01T01:00:00Z",
    "account_type": "GUEST",
    "login_id": null
  }
}
```

**실패 처리**

- 401 `TOKEN_REQUIRED` 또는 `INVALID_TOKEN` — 등록 화면으로 이동한다. 서버 장애 시 등록 화면으로 강제 이동하지 않는다.

## API-03 닉네임 변경

`PATCH /api/users/me`

사용자 ID, 토큰, 가입 시각과 공연 기록은 유지한다. 자신의 현재 닉네임과 같으면 200을 반환한다. 공개 랭킹은 현재 닉네임을 표시한다.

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
    "created_at": "2027-01-01T01:00:00Z",
    "account_type": "GUEST",
    "login_id": null
  }
}
```

**실패 처리**

- 422 `INVALID_NICKNAME` — 공통 닉네임 규칙 위반. 입력값을 유지하고 해당 필드 아래에 오류를 표시한다.
- 409 `NICKNAME_TAKEN` — 이미 쓰는 닉네임이다. 입력값을 유지하고 다른 닉네임을 안내한다.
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
| chart_id | 문자열 | 서버 `Charts`에 등록된 악보 버전. 곡, 악기, 난이도, 전체 음표 수를 가진다. |
| judgments | 문자열 배열 | 실제 음표 판정과 EXTRA를 발생 순서대로 담는다. 허용값은 PERFECT, GREAT, GOOD, WRONG, MISS, EXTRA다. 미입력은 MISS로 포함한다. EXTRA는 음표 수에 포함하지 않으며 마지막 음표 또는 게임 오버 뒤의 이벤트는 보내지 않는다. 1~50,000개 이벤트. |

위 6개 필드는 모두 필수다. `extra_hits`와 `song_id`는 보내지 않는다. 서버가 `judgments`에서 EXTRA 횟수를 집계하고 `Charts`에서 곡 ID를 읽는다. 프론트는 점수, 정확도, 등급, 콤보, 게이지, 클리어 여부를 제출하지 않는다. 서버가 `Charts` 정보와 judgments를 기준으로 계산한다.

**Request Body**

```json
{
  "play_id": "d17493c6-f61a-4c58-a618-0bd933822071",
  "mode": "LIVE",
  "instrument": "violin",
  "difficulty": "normal",
  "chart_id": "canon-violin-normal-v1",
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

예를 들어 첫 PERFECT 직후 구간 밖 키를 누른 뒤 GREAT를 판정했다면 배열은 `["PERFECT", "EXTRA", "GREAT", ...]`처럼 보낸다. 순서가 인내심 계산에 영향을 준다.

**Response Body · 최초 저장 201 / 동일 요청 재시도 200**

```json
{
  "record": {
    "record_id": "c727285f-87ed-4819-92d6-5530e2fc39eb",
    "play_id": "d17493c6-f61a-4c58-a618-0bd933822071",
    "instrument": "violin",
    "difficulty": "normal",
    "song_id": "canon",
    "chart_id": "canon-violin-normal-v1",
    "result": "CLEAR",
    "score": 81000,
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
    "extra_hits": 0,
    "is_max_combo": false,
    "is_perfect_play": false,
    "played_at": "2027-01-01T01:10:00Z"
  },
  "is_new_best": true,
  "is_new_instrument_best": true,
  "previous_best_score": null,
  "previous_instrument_best_score": null,
  "my_best": {
    "song_id": "canon",
    "instrument": "violin",
    "difficulty": "normal",
    "best_score": 81000,
    "best_combo": 9,
    "is_max_combo": false,
    "is_perfect_play": false,
    "best_record_id": "c727285f-87ed-4819-92d6-5530e2fc39eb",
    "updated_at": "2027-01-01T01:10:00Z"
  }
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
| instrument | string | flute, violin, piano, marimba, timpani, percussion |
| difficulty | string | easy, normal, hard |
| song_id | string | 곡 ID. 예: canon |
| chart_id | string | 검증에 사용한 악보 버전 |
| result | string | CLEAR 또는 GAME_OVER |
| score | integer | 0~100,000 |
| accuracy | number | 0~100. `score / 1000`이며 소수점 이하 최대 3자리 |
| grade | string | S, A, B, C, D, F |
| max_combo | integer | PERFECT·GREAT·GOOD의 연속 횟수 최댓값. WRONG과 MISS는 콤보를 0으로 초기화 |
| final_gauge | integer | 종료 시 인내심. 게임 오버는 0, 클리어는 1~100 |
| counts | object | PERFECT, GREAT, GOOD, WRONG, MISS 키를 모두 포함한다. 각 값은 0 이상의 정수 |
| extra_hits | integer | 칠 음표가 없을 때 누른 횟수 |
| is_max_combo | boolean | 이번 판이 클리어이고 WRONG, MISS, extra_hits가 모두 0 |
| is_perfect_play | boolean | is_max_combo이면서 GREAT, GOOD도 0 |
| played_at | string (UTC) | 서버의 최초 저장 시각 |

### 최고 기록 비교 필드 · API-04 응답 최상위

| 필드 | JSON 타입 | 비교 범위 |
|---|---|---|
| is_new_best | boolean | 같은 난이도 전체 악기에서 개인 최고 기록 갱신 |
| is_new_instrument_best | boolean | 같은 난이도와 악기에서 개인 최고 기록 갱신 |
| previous_best_score | integer 또는 null | 같은 난이도의 종전 개인 최고 점수 |
| previous_instrument_best_score | integer 또는 null | 같은 난이도와 악기의 종전 개인 최고 점수 |
| my_best | BestRecord 또는 null | 이번 판을 반영한 같은 곡·악기·난이도의 최고 기록. 클리어한 적이 없으면 null |

위 비교는 모두 같은 곡 안에서 한다.

### 중복 방지와 최고 기록

- DB에서 (user_id, play_id)를 유일하게 유지한다. 기록 삽입, 최고 기록 비교, BestRecords 갱신은 한 트랜잭션에서 처리한다.
- 최초 저장은 201이다. 같은 사용자가 같은 play_id와 같은 필드값으로 재요청하면 200과 최초 성공 본문을 그대로 반환한다. JSON 키 순서는 무시하고 판정 배열의 순서는 유지한다. 재시도 시 최고 기록 여부를 다시 계산하지 않는다.
- 최고 기록은 같은 난이도 안에서만 비교한다. 해당 난이도의 전체 악기와 해당 악기 각각에서 첫 클리어는 최고 기록 갱신이다. 이전 클리어가 없으면 이전 점수는 null이다. 게임 오버의 갱신 플래그는 모두 false이며 이전 점수는 그대로 반환한다.
- record의 counts는 5개 판정별 횟수, played_at은 최초 저장 시각이다. API-05와 API-06에서도 같은 record 구조를 사용한다.

### 계산 규칙

모든 난이도에 동일한 판정별 점수·게이지·콤보 정책을 적용한다. 악보 및 기존 프론트 판정 시간 범위로 난이도를 구분하고, 기록을 난이도별로 분류한다.

| 판정 | 점수 비중 | 게이지 변화 | 콤보 |
|---|---:|---:|---|
| PERFECT | 100% | +2 | +1 |
| GREAT | 80% | +1 | +1 |
| GOOD | 50% | 0 | +1 |
| WRONG | 0% | -8 | 0으로 초기화 |
| MISS | 0% | -10 | 0으로 초기화 |
| EXTRA | 점수에 포함하지 않음 | -2 | 유지 |

1. 인내심 게이지는 70에서 시작한다. 각 판정 직후 게이지 변화량을 적용하고 0~100 범위로 제한한다. 게이지가 0이 되는 즉시 `GAME_OVER`이며 이후 판정은 처리하지 않는다. 마지막 음표까지 게이지가 1 이상이면 `CLEAR`다.
2. `score = 100,000 × (PERFECT × 1.0 + GREAT × 0.8 + GOOD × 0.5) ÷ 악보의 전체 음표 수`이며 마지막에 한 번만 정수로 반올림한다. 게임 오버도 전체 음표 수로 나눈다. 콤보 및 남은 게이지에 따른 보너스는 없다.
3. `accuracy = score / 1000`이다.
4. 등급 Enum은 기능명세서에 따라 S, A, B, C, D, F를 사용한다. 점수 구간은 기존 API 초안의 기준을 이어받아 정확도 기준 S ≥ 95, A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, F < 60으로 적용한다. 게임 오버도 등급을 산출하며 클리어 여부는 `result`로 구분한다.
5. 콤보는 PERFECT·GREAT·GOOD에서 1씩 증가한다. WRONG 또는 MISS가 발생하면 현재 콤보를 0으로 초기화한다. `max_combo`는 플레이 중 기록한 현재 콤보의 최댓값이다. 콤보에 따른 점수 배율이나 추가 점수는 적용하지 않는다.
6. `final_gauge`는 공연 종료 시 게이지 정수 값이다. `GAME_OVER`는 0이며 `CLEAR`는 1~100이다.
7. 예시의 10음표 중 PERFECT 6회, GREAT 2회, GOOD 1회, WRONG 1회라면 점수는 `100,000 × (6 + 1.6 + 0.5) ÷ 10 = 81,000`, 정확도는 81.0%, 등급은 B다. 게이지는 `70 + (6×2) + (2×1) - 8 = 76`이며, 최대 콤보는 연속 성공 구간에 따라 계산한다.
8. 게임 오버 시 아직 판정되지 않은 음표는 MISS로 추가하지 않는다. 점수에서는 0점인 것과 같다. EXTRA 횟수는 서버가 배열에서 집계하고 음표 수에 포함하지 않으며, EXTRA만으로 게임 오버한 기록도 저장한다.

서버는 전달받은 판정 순서로 점수·게이지·콤보를 재계산한다. 원본 키 입력 시각은 전달받지 않으므로 클라이언트가 보고한 개별 판정의 시간적 진위까지 검증하지는 않는다.

## 조회 쿼리 공통 규칙

| 파라미터 | 적용 API | 기본값 | 허용값 |
|---|---|---|---|
| song_id | 05, 06, 07, 11 | 모두 생략 시 전체 곡 | 곡 ID (일치하지 않으면 빈 목록 또는 null) |
| difficulty | 05, 06, 07 | 05는 생략 시 전체. 06, 07은 필수 | 공통 난이도 값 3종 |
| instrument | 05, 06, 07 | 생략 시 전체 | 공통 악기 값 6종. all 또는 빈 문자열은 허용하지 않음 |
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
      "song_id": "canon",
      "chart_id": "canon-violin-normal-v1",
      "result": "CLEAR",
      "score": 81000,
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
      "extra_hits": 0,
      "is_max_combo": false,
      "is_perfect_play": false,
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
    "song_id": "canon",
    "chart_id": "canon-violin-normal-v1",
    "result": "CLEAR",
    "score": 81000,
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
    "extra_hits": 0,
    "is_max_combo": false,
    "is_perfect_play": false,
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

전체 악기 조회는 `GET /api/leaderboard?difficulty=normal`처럼 instrument를 생략한다. BestRecords에 곡, 난이도, 악기 필터를 먼저 적용한 뒤 사용자별 최고 기록 한 건을 선택하고, 전체 순위를 매긴 뒤 페이지를 나눈다. `max_combo`, `accuracy`, `played_at`은 최고 점수를 낸 판의 값이다. 회원 계정만 집계하며 게스트는 순위와 total에서 제외한다. 인증 없이 조회할 수 있고, 공개 응답에는 토큰과 내부 사용자 ID를 넣지 않는다.

| RankingItem 필드 | 타입 | 내용 |
|---|---|---|
| rank | integer | 페이지 전체에 걸쳐 1부터 시작하는 순위 |
| nickname | string | 현재 닉네임 |
| instrument, difficulty | 각각 string | 기록의 악기와 난이도 |
| score, max_combo | 각각 integer | 최종 점수와 최대 콤보 |
| accuracy | number | 최고 점수 ÷ 1,000 (0~100%) |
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
      "score": 81000,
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
2. 그 판의 최대 콤보가 높은 기록
3. 서버에 먼저 저장된 기록(played_at 오름차순)
4. 세 값까지 같으면 record_id의 문자열 오름차순

공동 순위 없이 1부터 연속으로 부여한다. 2페이지의 첫 순위는 size가 20이면 21이다.


## API-08 회원가입

`POST /api/auth/signup`

토큰 없이 호출하면 새 회원을 만든다. 게스트 토큰을 함께 보내면 그 게스트를 회원으로 바꾼다. 사용자 ID와 기존 기록이 그대로 남고, 기존 게스트 토큰은 폐기한다. 기존 API로 기록을 저장했던 게스트는 전환 후 회원 랭킹 집계 대상이 된다. 새 시작 화면의 게스트 연주는 계정을 만들지 않고, 결과 창에서 로그인하거나 가입하면 프론트가 그 회원 토큰으로 API-04를 호출해 저장한다.

| 필드 | 규칙 |
|---|---|
| login_id | 영문 소문자, 숫자, 밑줄 4~20자. 중복 불가 |
| password | 8~64자. 서버는 해시만 저장한다 |
| nickname | 공통 닉네임 규칙 |

**Request Body**

```json
{ "login_id": "yeonwoo", "password": "<비밀번호>", "nickname": "연우" }
```

**Response Body · 201**

```json
{
  "user": {
    "user_id": "7f5a414b-508f-4653-9814-202b82fc2cbe",
    "nickname": "연우",
    "created_at": "2027-01-01T01:00:00Z",
    "account_type": "MEMBER",
    "login_id": "yeonwoo"
  },
  "access_token": "<발급된 토큰>",
  "token_type": "Bearer"
}
```

**실패 처리**

- 409 `LOGIN_ID_TAKEN` — 이미 쓰는 ID다.
- 409 `NICKNAME_TAKEN` — 다른 사용자가 쓰는 닉네임이다. 게스트 전환 시 자기 닉네임은 그대로 쓸 수 있다.
- 409 `ALREADY_MEMBER` — 회원 토큰으로 호출했다.
- 422 `INVALID_LOGIN_ID` / `INVALID_PASSWORD` / `INVALID_NICKNAME` — 해당 필드 아래에 오류를 표시한다.
- 401 `INVALID_TOKEN` — 보낸 토큰이 잘못됐다. 새 회원을 대신 만들지 않는다.

## API-09 로그인

`POST /api/auth/login`

**Request Body**

```json
{ "login_id": "yeonwoo", "password": "<비밀번호>" }
```

**Response Body · 200** API-08과 같은 구조다.

로그인 전에 게스트로 남긴 기록은 그 게스트에게 남는다. 회원 계정으로 합치지 않는다.

**실패 처리**

- 401 `INVALID_CREDENTIALS` — ID 또는 비밀번호가 다르다. 어느 쪽이 틀렸는지 알려주지 않는다.

## API-10 로그아웃

`POST /api/auth/logout`

요청에 쓴 토큰의 세션을 지운다. 다른 기기의 로그인은 유지한다. **Response · 204** 본문 없음.

## API-11 곡·악기·난이도별 내 최고 기록

`GET /api/records/me/bests?song_id=canon`

내 BestRecords를 모두 반환한다. 곡 ID, 악기, 난이도 순으로 정렬한다. 한 번도 클리어하지 않은 조합은 포함하지 않는다.

**Response Body · 200**

```json
{
  "items": [
    {
      "song_id": "canon",
      "instrument": "violin",
      "difficulty": "hard",
      "best_score": 98073,
      "best_combo": 412,
      "is_max_combo": true,
      "is_perfect_play": false,
      "best_record_id": "c727285f-87ed-4819-92d6-5530e2fc39eb",
      "updated_at": "2027-01-02T01:10:00Z"
    }
  ]
}
```

`best_combo`는 역대 최대 콤보이며 최고 점수를 낸 판의 값과 다를 수 있다. `is_max_combo`, `is_perfect_play`는 한 번이라도 달성하면 true다.

## API-12 곡과 악보 목록

`GET /api/songs`

곡마다 악보 목록을 함께 반환한다. 곡·악기·난이도마다 최신 버전 하나만 포함한다. 프론트는 `file_path`의 JSON 파일에서 음표를 읽고, API-04에 그 `chart_id`를 보낸다.

**Response Body · 200**

```json
{
  "items": [
    {
      "song_id": "canon",
      "title": "캐논",
      "composer": "파헬벨",
      "bpm": 66,
      "duration_ms": 120000,
      "charts": [
        {
          "chart_id": "canon-violin-normal-v1",
          "instrument": "violin",
          "difficulty": "normal",
          "total_notes": 10,
          "file_path": "scores/canon/violin-normal-v1.json"
        }
      ]
    }
  ]
}
```

길이와 음표 수는 예시 값이다. 카탈로그 미등록 상태는 `{"items":[]}`를 반환한다. 음표는 아직 게임 코드 안에 있어 `file_path`의 JSON 파일은 만들지 않았다.

## 부록 A. 프론트엔드 TypeScript 타입

```ts
export type UUID = string;
export type UtcTime = string;
export type Instrument = 'flute' | 'violin' | 'piano' | 'marimba' | 'timpani' | 'percussion';
export type Judgment = 'PERFECT' | 'GREAT' | 'GOOD' | 'WRONG' | 'MISS';
export type JudgmentEvent = Judgment | 'EXTRA';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type Mode = 'PRACTICE' | 'LIVE';
export type Result = 'CLEAR' | 'GAME_OVER';
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export type NicknameBody = { nickname: string };
export type User = {
  user_id: UUID;
  nickname: string;
  created_at: UtcTime;
  account_type: 'GUEST' | 'MEMBER';
  login_id: string | null;
};
export type UserResponse = { user: User };
export type GuestResponse = UserResponse & {
  guest_token: string;
  token_type: 'Bearer';
};

export type SaveRecordBody = {
  play_id: UUID;
  mode: "LIVE";
  instrument: Instrument;
  difficulty: Difficulty;
  chart_id: string;
  judgments: JudgmentEvent[];
};

export type PlayRecord = {
  record_id: UUID;
  play_id: UUID;
  instrument: Instrument;
  difficulty: Difficulty;
  song_id: string;
  chart_id: string;
  result: Result;
  score: number;
  accuracy: number;
  grade: Grade;
  max_combo: number;
  final_gauge: number;
  counts: Record<Judgment, number>;
  extra_hits: number;
  is_max_combo: boolean;
  is_perfect_play: boolean;
  played_at: UtcTime;
};

export type SaveRecordResponse = {
  record: PlayRecord;
  is_new_best: boolean;
  is_new_instrument_best: boolean;
  previous_best_score: number | null;
  previous_instrument_best_score: number | null;
  my_best: BestRecord | null;
};

export type Pagination = { page?: number; size?: number };
export type RecordsQuery = Pagination & { song_id?: string; difficulty?: Difficulty; instrument?: Instrument };
export type BestQuery = { song_id?: string; difficulty: Difficulty; instrument?: Instrument };
export type LeaderboardQuery = BestQuery & Pagination;
export type Page<T> = { items: T[]; page: number; size: number; total: number };
export type BestResponse = { best: PlayRecord | null };
export type RankingItem = Pick<PlayRecord, 'instrument' | 'difficulty' | 'max_combo' | 'score' | 'accuracy' | 'played_at'> & {
  rank: number;
  nickname: string;
};
export type BestRecord = {
  song_id: string;
  instrument: Instrument;
  difficulty: Difficulty;
  best_score: number;
  best_combo: number;
  is_max_combo: boolean;
  is_perfect_play: boolean;
  best_record_id: UUID;
  updated_at: UtcTime;
};
export type Chart = {
  chart_id: string;
  instrument: Instrument;
  difficulty: Difficulty;
  total_notes: number;
  file_path: string;
};
export type Song = {
  song_id: string;
  title: string;
  composer: string;
  bpm: number;
  duration_ms: number;
  charts: Chart[];
};
export type SongsResponse = { items: Song[] };
export type BestsQuery = { song_id?: string };
export type BestsResponse = { items: BestRecord[] };
export type LoginBody = { login_id: string; password: string };
export type SignupBody = LoginBody & { nickname: string };
export type AuthResponse = UserResponse & { access_token: string; token_type: 'Bearer' };
export type ErrorResponse = {
  error: { code: string; message: string; field: string | null };
};
```

## 부록 B. DB와 API 필드 매핑

| DB 필드 | JSON 필드 | 처리 |
|---|---|---|
| Users.id | user.user_id | 서버가 발급한 사용자 UUID |
| Users.account_type, login_id | user.account_type, user.login_id | 본인 응답에만 포함 |
| Users.password_hash | password | 해시만 저장하고 반환하지 않음 |
| Sessions.token_hash | guest_token, access_token | 발급할 때만 원본 토큰 반환. 해시 값은 비공개 |
| Charts.song_id | song_id | PlayRecords.chart_id로 조회 |
| PlayRecords.extra_hits | extra_hits | judgments에서 EXTRA를 서버가 집계 |
| WRONG·MISS·extra_hits·GREAT·GOOD 횟수 | is_max_combo, is_perfect_play | 저장하지 않고 계산 |
| BestRecords | my_best, API-11 items | 열 이름 그대로 |
| PlayRecords.id | record_id | 서버가 최초 저장 시 발급 |
| PlayRecords.play_id | play_id | 프론트가 실전 시작 시 발급. 재시도 시 유지, 재도전 시 새로 발급 |
| is_cleared | result | true는 CLEAR, false는 GAME_OVER |
| remaining_gauge | final_gauge | 종료 시 인내심 0~100 |
| perfect_count 등 5개 열 | counts | 대문자 판정 키 5개를 0회까지 모두 반환 |
| judgments | judgments | 요청의 판정 순서 보관. 응답에는 집계값만 포함 |
| best_snapshot | 기록 저장 응답의 갱신 여부, 이전 점수, my_best | 같은 요청을 재전송해도 최초 결과 유지 |
| Charts.instrument, Charts.difficulty | instrument, difficulty | PlayRecords.chart_id로 조회. 요청 값이 Charts와 다르면 INVALID_CHART |
| score | score | 100,000점 만점 값 저장 |
| accuracy | accuracy | score ÷ 1,000. DECIMAL(6,3) |

그 외 같은 이름의 필드는 그대로 매핑한다. 최고 기록과 랭킹은 곡과 난이도별로 조회한다. 기존 DB를 옮기는 순서는 [ERD 구현 문서](ERD_IMPLEMENTATION.md)에 있다. 등급은 점수에서 조회 시 계산하므로 정책 변경 후 기존 점수·정확도·기록은 보존하고 표시 등급만 새 기준으로 계산한다.
