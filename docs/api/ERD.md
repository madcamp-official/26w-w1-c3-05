# MADchestra ERD

**v2.1** · 2027/01/02 · 회원가입, 곡·악보 테이블, 곡·악기·난이도별 최고 기록 반영

사용자는 게스트 또는 회원이다. 한 사용자는 로그인 세션, 실전 공연 기록, 최고 기록을 각각 0개 이상 가진다.

![ERD](ERD.png)

## 1. 테이블 관계

```mermaid
erDiagram
    Users ||--o{ Sessions : "로그인 유지"
    Users ||--o{ PlayRecords : "공연 기록 보유"
    Users ||--o{ BestRecords : "최고 기록 보유"
    PlayRecords ||--o| BestRecords : "최고 점수를 낸 판"
    Songs ||--o{ Charts : "악보"
    Charts ||--o{ PlayRecords : "연주한 악보"
    Songs ||--o{ BestRecords : "곡별 기록"
    Songs {
        VARCHAR id PK
        VARCHAR title
        VARCHAR composer
        INT bpm
        INT duration_ms
    }
    Charts {
        VARCHAR id PK
        VARCHAR song_id FK
        VARCHAR instrument
        VARCHAR difficulty
        INT version
        INT total_notes
        VARCHAR file_path
    }
    Users {
        UUID id PK
        VARCHAR account_type
        VARCHAR nickname UK
        VARCHAR login_id UK
        VARCHAR password_hash
        DATETIME created_at
    }
    Sessions {
        UUID id PK
        UUID user_id FK
        VARCHAR token_hash UK
        DATETIME created_at
        DATETIME expires_at
    }
    PlayRecords {
        UUID id PK
        UUID user_id FK
        UUID play_id
        VARCHAR chart_id FK
        INT score
        DECIMAL accuracy
        INT max_combo
        INT perfect_count
        INT great_count
        INT good_count
        INT wrong_count
        INT miss_count
        INT extra_hits
        INT remaining_gauge
        BOOLEAN is_cleared
        FLOAT progress
        DATETIME played_at
        JSON judgments
        JSON best_snapshot
    }
    BestRecords {
        UUID id PK
        UUID user_id FK
        VARCHAR song_id FK
        VARCHAR instrument
        VARCHAR difficulty
        UUID best_record_id FK,UK
        INT best_score
        INT best_combo
        BOOLEAN is_max_combo
        BOOLEAN is_perfect_play
        DATETIME updated_at
    }
```

**PK**는 기본 키, **FK**는 외래 키, **UQ**는 고유 키다. Mermaid 도식에서는 고유 키를 **UK**로 표시한다.

- `UNIQUE (user_id, play_id)`: 같은 공연이 두 번 저장되지 않는다.
- `UNIQUE (user_id, song_id, instrument, difficulty)`: 조합마다 최고 기록은 한 줄이다.
- `UNIQUE (best_record_id)`: 하나의 플레이 기록이 둘 이상의 최고 점수 기록을 참조하지 않는다.

## 2. Users · 사용자

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `UUID` | 사용자 식별자 |
| – | `account_type` | `VARCHAR` | `GUEST` 또는 `MEMBER` |
| UQ | `nickname` | `VARCHAR(12)` | 닉네임 · 중복 불가 (영문 대소문자 구분 없음) |
| UQ | `login_id` | `VARCHAR(20)` | 로그인 ID · 게스트는 NULL |
| – | `password_hash` | `VARCHAR` | 비밀번호 해시 · 게스트는 NULL |
| – | `created_at` | `DATETIME` | 최초 등록 시각 |

`GUEST`는 `login_id`와 `password_hash`가 모두 NULL이고, `MEMBER`는 둘 다 값이 있어야 한다. 비밀번호는 원문을 저장하지 않고 argon2 또는 bcrypt 해시만 저장한다.

## 3. Sessions · 로그인 세션

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `UUID` | 세션 식별자 |
| FK | `user_id` | `UUID` | 사용자 ID |
| UQ | `token_hash` | `VARCHAR` | 토큰 해시 |
| – | `created_at` | `DATETIME` | 발급 시각 |
| – | `expires_at` | `DATETIME` | 만료 시각 · 게스트는 NULL |

회원은 여러 기기에서 로그인할 수 있으므로 `Users.token_hash`를 이 테이블로 옮긴다.

## 4. PlayRecords · 실전 공연 기록

한 판마다 한 줄씩 쌓는다. 곡, 악기, 난이도는 저장하지 않고 `chart_id`로 `Charts`에서 읽는다.

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `UUID` | 기록 ID · record_id |
| FK | `user_id` | `UUID` | 사용자 ID |
| – | `play_id` | `UUID` | 공연별 요청 ID |
| FK | `chart_id` | `VARCHAR` | 연주한 악보 (`Charts.id`) |
| – | `score` | `INT` | 0~100,000 |
| – | `accuracy` | `DECIMAL(6,3)` | 점수 ÷ 1,000 |
| – | `max_combo` | `INT` | 이번 판의 최대 콤보 |
| – | `perfect_count` | `INT` | PERFECT 횟수 |
| – | `great_count` | `INT` | GREAT 횟수 |
| – | `good_count` | `INT` | GOOD 횟수 |
| – | `wrong_count` | `INT` | WRONG 횟수 |
| – | `miss_count` | `INT` | MISS 횟수 |
| – | `extra_hits` | `INT` | judgments의 EXTRA 이벤트를 서버가 집계한 횟수 |
| – | `remaining_gauge` | `INT` | 최종 인내심 |
| – | `is_cleared` | `BOOLEAN` | 클리어 여부 |
| – | `progress` | `FLOAT` | 곡 진행률 (%) |
| – | `played_at` | `DATETIME` | 최초 저장 시각 |
| – | `judgments` | `JSON` | EXTRA 포함 발생 순서대로 기록한 판정 |
| – | `best_snapshot` | `JSON` | 저장 당시 최고 기록 비교 |

## 5. BestRecords · 곡·악기·난이도별 최고 기록

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `UUID` | 식별자 |
| FK | `user_id` | `UUID` | 사용자 ID |
| FK | `song_id` | `VARCHAR` | 곡 ID (`Songs.id`) |
| – | `instrument` | `VARCHAR` | 악기 |
| – | `difficulty` | `VARCHAR` | 난이도 |
| FK/UQ | `best_record_id` | `UUID` | 최고 점수를 낸 `PlayRecords.id` |
| – | `best_score` | `INT` | 최고 점수 |
| – | `best_combo` | `INT` | 역대 최대 콤보 |
| – | `is_max_combo` | `BOOLEAN` | MAX COMBO 달성 여부 |
| – | `is_perfect_play` | `BOOLEAN` | PERFECT PLAY 달성 여부 |
| – | `updated_at` | `DATETIME` | 마지막 갱신 시각 |

곡은 하나로 두고 악기로 나눈다. 캐논을 바이올린과 피아노로 연주하면 `song_id`는 같고 `instrument`가 다른 두 줄이 생긴다.

`BestRecords`는 `chart_id` 대신 곡·악기·난이도를 키로 쓴다. 악보를 고쳐 새 버전을 올려도 최고 기록이 이어진다.

### 갱신 규칙

- 클리어한 판만 반영한다. 기록 저장과 같은 트랜잭션에서 처리한다.
- `best_score`, `best_record_id`: 점수가 더 높거나, 점수가 같고 그 판의 최대 콤보가 더 높으면 바꾼다.
- `best_combo`: 더 큰 값으로 바꾼다. 최고 점수를 낸 판과 다른 판일 수 있다.
- `is_max_combo`: WRONG, MISS, `extra_hits`가 모두 0인 클리어를 한 번이라도 하면 true다.
- `is_perfect_play`: 위 조건에 더해 GREAT, GOOD도 0인 클리어를 한 번이라도 하면 true다.
- 한 번 true가 된 값은 false로 돌아가지 않는다.

## 6. 저장 및 조회 규칙

| 항목 | 적용 기준 |
|---|---|
| 중복 저장 | 같은 사용자가 동일한 공연 ID와 내용으로 다시 요청하면 최초 결과를 반환한다. 내용이 다르면 409 오류를 반환한다. |
| 점수 | 기능명세서 기준 100,000점 만점이다. 정확도(%)는 점수를 1,000으로 나눈 값이다. |
| 개인 기록 | 실전 클리어와 게임 오버를 모두 저장한다. |
| 공개 랭킹 | `BestRecords`에서 조회한다. 현재 계정 유형이 MEMBER인 사용자만 표시한다. 비회원도 조회 가능하다. |
| 게스트 → 회원 | 게스트가 가입하면 같은 `Users` 행을 `MEMBER`로 바꾼다. 기록은 그대로 남는다. |

## 7. Songs · 곡

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `VARCHAR` | 곡 ID (예: `canon`, `four_seasons`) |
| – | `title` | `VARCHAR` | 곡 제목 |
| – | `composer` | `VARCHAR` | 작곡가 |
| – | `bpm` | `INT` | 기본 빠르기 |
| – | `duration_ms` | `INT` | 곡 길이 |

## 8. Charts · 악보

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `VARCHAR` | `chart_id` (예: `canon-violin-normal-v1`) |
| FK | `song_id` | `VARCHAR` | 곡 ID |
| – | `instrument` | `VARCHAR` | 악기 |
| – | `difficulty` | `VARCHAR` | `easy`, `normal`, `hard` |
| – | `version` | `INT` | 악보 버전 |
| – | `total_notes` | `INT` | 전체 음표 수 · 점수 계산에 사용 |
| – | `file_path` | `VARCHAR` | 음표 파일 경로 (예: `scores/canon/violin-normal-v1.json`) |

- `UNIQUE (song_id, instrument, difficulty, version)`
- 음표 데이터는 DB에 넣지 않고 `frontend/public/scores/` 아래 JSON 파일로 둔다. 곡과는 `Songs.id` → `Charts.song_id` → `Charts.file_path`로 이어진다.
- 프론트는 API-12에서 `file_path`를 받아 파일을 읽는다. 서버는 점수 계산에 `total_notes`만 쓴다. `total_notes`는 악보를 등록할 때 파일의 음표를 세어 넣는다.
- 지금 캐논 음표는 `frontend/src/game/score/canonInC.ts` 코드 안에 있다. 난이도별 JSON 파일로 옮겨야 한다.
- 랭킹은 `Charts`가 아니라 `BestRecords`에서 만든다. `Charts`는 `PlayRecords`를 참조하지 않고, `PlayRecords.chart_id`가 `Charts`를 참조한다.
- 기록이 있는 악보 행은 고치거나 지우지 않는다. 악보가 바뀌면 새 버전 행을 추가한다.

## 9. 기존 DB에서 옮기기

1. `Users`에 `account_type`(기존 행은 `GUEST`), `login_id`, `password_hash`를 추가한다.
   겹치는 닉네임은 먼저 등록한 사용자만 그대로 두고 나머지는 뒤에 숫자를 붙인 다음 고유 제약을 건다.
2. `Sessions`를 만들고 `Users.token_hash`를 옮긴 뒤 열을 지운다. 기존 게스트 토큰은 계속 쓸 수 있다.
3. `Songs`와 `Charts`를 만들고, 기존 기록의 모든 `chart_id`를 `Charts`에 넣는다. `PlayRecords.chart_id`에 FK를 걸고 `instrument`, `difficulty` 열과 두 랭킹 인덱스를 지운다. `extra_hits`(기존 행은 0)를 추가한다.
4. 이미 0003에서 확정한 100,000점 만점 점수와 정확도를 보존한다. 0004는 기존 악보의 정확한 메타데이터, 음표 수 및 점수가 일치하지 않으면 마이그레이션을 중단한다.
5. `BestRecords`를 만들고 기존 클리어 기록으로 채운다.

기존 행의 `extra_hits`는 알 수 없으므로 0으로 두되 미확인 상태로 표시하고 과거 메달을 소급 부여하지 않는다. 기존 데이터를 자동 삭제하지 않는다. 0004 및 배포 전제 조건은 [구현 문서](ERD_IMPLEMENTATION.md)를 따른다.
