# 눈치 보는 오케스트라 ERD

사용자 한 명은 실전 공연 기록을 0개 이상 가질 수 있다. 각 공연 기록은 한 사용자에게만 속한다.

## 1. 테이블 관계

```mermaid
erDiagram
    Users ||--o{ PlayRecords : "공연 기록 보유"
    Users {
        UUID id PK
        VARCHAR nickname
        VARCHAR token_hash UK
        DATETIME created_at
    }
    PlayRecords {
        UUID id PK
        UUID user_id FK
        UUID play_id
        VARCHAR chart_id
        VARCHAR instrument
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
```

**PK**는 기본 키, **FK**는 외래 키, **UQ**는 고유 키다. Mermaid 도식에서는 고유 키를 **UK**로 표시한다. 자료형의 길이와 정밀도는 아래 표에 명시한다.

- `PlayRecords.user_id`는 `Users.id`를 참조한다.
- `UNIQUE (user_id, play_id)`로 한 사용자의 동일 공연이 두 번 저장되지 않도록 한다.

## 2. Users · 사용자

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `UUID` | 사용자 식별자 |
| – | `nickname` | `VARCHAR(12)` | 닉네임 · 중복 허용 |
| UQ | `token_hash` | `VARCHAR` | 게스트 토큰 해시 |
| – | `created_at` | `DATETIME` | 최초 등록 시각 |

## 3. PlayRecords · 실전 공연 기록

| 키 | 필드 | 자료형 | 설명 |
|---|---|---|---|
| PK | `id` | `UUID` | 기록 ID · record_id |
| FK | `user_id` | `UUID` | 사용자 ID |
| – | `play_id` | `UUID` | 공연별 요청 ID |
| – | `chart_id` | `VARCHAR` | 악보 버전 |
| – | `instrument` | `VARCHAR` | 선택한 악기 |
| – | `score` | `INT` | 최종 점수 |
| – | `accuracy` | `DECIMAL(6,3)` | 정확도 (%) |
| – | `max_combo` | `INT` | 최대 콤보 |
| – | `perfect_count` | `INT` | PERFECT 횟수 |
| – | `great_count` | `INT` | GREAT 횟수 |
| – | `good_count` | `INT` | GOOD 횟수 |
| – | `wrong_count` | `INT` | WRONG 횟수 |
| – | `miss_count` | `INT` | MISS 횟수 |
| – | `extra_hits` | `INT` | 판정 구간 밖 입력 수 |
| – | `remaining_gauge` | `INT` | 최종 인내심 |
| – | `is_cleared` | `BOOLEAN` | 클리어 여부 |
| – | `progress` | `FLOAT` | 곡 진행률 (%) |
| – | `played_at` | `DATETIME` | 최초 저장 시각 |
| – | `judgments` | `JSON` | 순서대로 기록한 판정 |
| – | `best_snapshot` | `JSON` | 저장 당시 최고 기록 비교 |

## 4. 저장 및 조회 규칙

| 항목 | 적용 기준 |
|---|---|
| 중복 저장 | 같은 사용자가 동일한 공연 ID와 내용으로 다시 요청하면 최초 결과와 당시 최고 기록 비교값을 반환한다. 내용이 다르면 409 오류를 반환한다. |
| 점수 | 100,000점 만점이며 정확도(%)는 최종 점수를 1,000으로 나눈 값이다. 예를 들어 97,400점은 97.4%다. |
| 클리어 | 마지막 음표까지 연주한 뒤 인내심이 1 이상이면 클리어한다. 인내심이 0이 되면 즉시 게임 오버다. |
| 개인 기록 | 실전 클리어와 게임 오버를 모두 저장한다. |
| 공개 랭킹 | 클리어 기록에서 사용자별 최고 기록 한 건을 조회한다. 악기별 랭킹은 악기 필터를 먼저 적용한다. |

악보 데이터는 서버 파일로 관리하고 `chart_id`로 버전을 식별한다. 랭킹은 별도 테이블 없이 `PlayRecords`에서 집계한다.
