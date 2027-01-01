# 눈치 보는 오케스트라 API 명세서

**현재 버전: v1.1** · 수정일 2027/01/01 · 작성자 신채훈

## 변경 이력

| 버전 | 수정일 | 작성자 | 변경 내용 |
|---|---|---|---|
| v1.1 | 2027/01/01 | 신채훈 | 난이도(difficulty) 필드, 조회 조건, INVALID_DIFFICULTY 오류 추가<br>점수를 100,000점 만점으로 변경하고 정확도를 점수 ÷ 1,000으로 변경<br>등급 기준과 동점 비교 순서를 기능명세서에 맞춤<br>구간 밖 연타를 extra_hits 대신 judgments의 EXTRA로 전송<br>최고 기록과 랭킹을 난이도별로 구분 |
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

## 공통 규칙

- JSON 필드명은 snake_case를 사용한다. 본문이 있으면 `Content-Type: application/json`을 보낸다. GET에는 본문을 보내지 않는다. 성공 시 아래 객체를 그대로 반환한다.
- 인증은 API-01에서 발급한 게스트 토큰을 `Authorization: Bearer <guest_token>`으로 전달한다. 서버가 토큰으로 사용자를 결정한다. 사용자 ID를 요청 본문으로 받지 않는다. 브라우저는 재접속을 위해 토큰을 보관한다. 초기 버전에서는 별도 갱신 없이 서버 폐기 전까지 유효하다.
- ID는 문자열이며 사용자·공연·기록 ID는 UUID, 시각은 서버가 기록하는 UTC ISO 8601 형식이다. 악기는 `flute`, `violin`, `piano`, `marimba`, 난이도는 `easy`, `normal`, `hard`만 허용한다.
- 정의되지 않은 본문 필드, 필수값 누락, 잘못된 타입은 422로 응답한다. 숫자 필드에 문자열이나 불리언을 허용하지 않는다.
- 닉네임은 앞뒤 공백 제거 및 NFC 정규화 후 한글 완성형, 영문, 숫자, 밑줄로 구성한 2~12자다. 중복을 허용하며 동일인 판단은 user_id로 한다.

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
| chart_id | 문자열 | 서버에 등록된 악보 버전. 난이도마다 다르며 초기 공통 악보는 canon-easy-v1, canon-normal-v1, canon-hard-v1 |
| judgments | 문자열 배열 | 일어난 순서대로 음표 판정값과 `EXTRA`를 담는다. 음표마다 판정값 하나를 넣고 미입력은 MISS로 포함한다. 판정 구간 밖 추가 입력은 그 시점에 `EXTRA`를 하나씩 넣는다. 게임 오버 후 남은 음표는 제외한다. |

위 6개 필드는 모두 필수다. 프론트는 점수, 정확도, 등급, 콤보, 게이지, 클리어 여부를 제출하지 않는다. 서버가 순서대로 계산한다.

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
    "EXTRA",
    "EXTRA",
    "PERFECT",
    "GREAT"
  ]
}
```

**Response Body · 201**

```json
{
  "record": {
    "record_id": "c727285f-87ed-4819-92d6-5530e2fc39eb",
    "play_id": "d17493c6-f61a-4c58-a618-0bd933822071",
    "instrument": "violin",
    "difficulty": "normal",
    "chart_id": "canon-normal-v1",
    "result": "CLEAR",
    "score": 81000,
    "accuracy": 81.0,
    "grade": "C",
    "max_combo": 7,
    "final_gauge": 69,
    "counts": {
      "PERFECT": 6,
      "GREAT": 2,
      "GOOD": 1,
      "WRONG": 1,
      "MISS": 0
    },
    "extra_hits": 2,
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
- 422 `INVALID_JUDGMENTS` — 빈 배열, 알 수 없는 값, EXTRA를 제외한 판정 수가 음표 수를 초과, 인내심 0 이후 또는 마지막 음표 이후의 값, 게이지가 남은 미완주 기록. 저장하지 않고 결과 화면에 검증 실패를 표시한다.
- 401, 500, 503 및 통신 실패 시 결과를 화면에 유지한다. 성공 확인 전에는 최고 기록 갱신을 표시하지 않는다.

### 중복 방지와 최고 기록

- DB에서 (user_id, play_id)를 유일하게 유지한다. 기록 삽입과 최고 기록 비교는 한 트랜잭션에서 처리한다.
- 최초 저장은 201이다. 같은 사용자가 같은 play_id와 같은 필드값으로 재요청하면 200과 최초 성공 본문을 그대로 반환한다. JSON 키 순서는 무시하고 판정 배열의 순서는 유지한다. 재시도 시 최고 기록 여부를 다시 계산하지 않는다.
- 최고 기록은 같은 난이도 안에서만 비교한다. 해당 난이도의 전체 악기와 해당 악기 각각에서 첫 클리어는 최고 기록 갱신이다. 이전 클리어가 없으면 이전 점수는 null이다. 게임 오버의 갱신 플래그는 모두 false이며 이전 점수는 그대로 반환한다.
- record의 counts는 5개 판정별 횟수, extra_hits는 judgments에 담긴 EXTRA 개수, played_at은 최초 저장 시각이다. API-05와 API-06에서도 같은 record 구조를 사용한다.

### 계산 규칙

난이도별 판정 범위와 인내심 증감량은 [기능명세서](../planning/오케스트라_기능명세서.md)의 세부 정책 2, 3번을 따른다.

1. 인내심은 70에서 시작한다. judgments를 순서대로 읽으며 선택한 난이도의 증감량을 더하고, 값마다 0~100으로 제한한다. 소수로 계산한다. 한 번이라도 0이면 즉시 GAME_OVER이며 마지막 음표에서도 이 규칙이 우선한다. 끝까지 0보다 크면 CLEAR다.
2. score는 `100,000 × (PERFECT × 1.0 + GREAT × 0.8 + GOOD × 0.5) ÷ 악보의 전체 음표 수`를 정수로 반올림한 값이다. 게임 오버도 악보의 전체 음표 수로 나눈다. 콤보와 남은 인내심에 따른 보너스는 없다.
3. accuracy는 score ÷ 1,000이다. 화면에는 소수점 첫째 자리까지 표시한다.
4. 등급은 score 기준으로 S ≥ 97,000, A ≥ 95,000, B ≥ 90,000, C ≥ 80,000, D < 80,000이다. 게임 오버도 등급을 표시하며 클리어 여부는 result로 구분한다.
5. EXTRA는 인내심만 줄인다. 점수, 콤보, 음표 수에는 영향을 주지 않는다.
6. final_gauge는 정수로 반올림하되 0보다 크면 최소 1로 저장한다.
7. 예시의 점수는 (6 × 1.0 + 2 × 0.8 + 1 × 0.5) ÷ 10 × 100,000 = 81,000점이고 정확도는 81%, 등급은 C다. 보통 난이도 기준으로 인내심은 70에서 PERFECT 6회 +6, GREAT 2회 +1, WRONG −5, EXTRA 2회 −3을 더해 69다. 최대 콤보는 7이다.
8. 쉬움에서 첫 7개 음표가 모두 MISS라면 7번째에 인내심이 0이 되어 게임 오버로 저장한다.

판정 순서를 받으면 게이지 상한과 콤보 초기화를 재현할 수 있다. 원본 키 입력 시각은 받지 않으므로 클라이언트가 보고한 개별 판정의 진위까지 검증하지는 않는다.

### 조회 쿼리 공통 규칙

| 파라미터 | 적용 API | 기본값 | 허용값 |
|---|---|---|---|
| difficulty | 05, 06, 07 | 05는 생략 시 전체. 06, 07은 필수 | 공통 난이도 값 3종 |
| instrument | 05, 06, 07 | 생략 시 전체 | 공통 악기 값 4종. all 또는 빈 문자열은 허용하지 않음 |
| page | 05, 07 | 1 | 1 이상의 정수 |
| size | 05, 07 | 20 | 1~100의 정수 |

total은 필터 적용 후 전체 항목 수다. 요청한 페이지에 데이터가 없으면 200과 빈 items를 반환하고 total은 유지한다.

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
      "score": 81000,
      "accuracy": 81.0,
      "grade": "C",
      "max_combo": 7,
      "final_gauge": 69,
      "counts": {
        "PERFECT": 6,
        "GREAT": 2,
        "GOOD": 1,
        "WRONG": 1,
        "MISS": 0
      },
      "extra_hits": 2,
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
    "score": 81000,
    "accuracy": 81.0,
    "grade": "C",
    "max_combo": 7,
    "final_gauge": 69,
    "counts": {
      "PERFECT": 6,
      "GREAT": 2,
      "GOOD": 1,
      "WRONG": 1,
      "MISS": 0
    },
    "extra_hits": 2,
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
      "max_combo": 7,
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
2. 최대 콤보가 높은 기록
3. 서버에 먼저 저장된 기록
4. 세 값까지 같으면 record_id의 문자열 오름차순

공동 순위 없이 1부터 연속으로 부여한다. 2페이지의 첫 순위는 size가 20이면 21이다. 같은 닉네임을 쓰는 다른 사용자의 기록은 각각 표시한다.
