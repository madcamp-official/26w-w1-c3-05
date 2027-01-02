# MADchestra ERD v2 — 백엔드 구현

[PR #32](https://github.com/madcamp-official/26w-w1-c3-05/pull/32)의 설계안을
현재 dev 및 [PR #33](https://github.com/madcamp-official/26w-w1-c3-05/pull/33)의 점수 체계에 맞춰 구현했다.
실제 SQLite 스키마의 기준은 `backend/alembic/versions/0004_erd_v2.py`이다.
#32의 기획 문서와 충돌하지 않도록 구현 상세를 별도 파일로 관리한다.

## ERD

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "인증 세션"
    USERS ||--o{ PLAY_RECORDS : "실전 기록"
    SONGS ||--o{ CHARTS : "악보 버전"
    CHARTS ||--o{ PLAY_RECORDS : "연주 악보"
    USERS ||--o{ BEST_RECORDS : "최고 기록"
    SONGS ||--o{ BEST_RECORDS : "곡별 기록"
    PLAY_RECORDS ||--o| BEST_RECORDS : "최고 점수 기록"
    USERS {
        UUID id PK
        VARCHAR account_type
        VARCHAR nickname UK
        VARCHAR login_id UK "게스트 NULL"
        VARCHAR password_hash "게스트 NULL"
        DATETIME created_at
    }
    SESSIONS {
        UUID id PK
        UUID user_id FK
        VARCHAR token_hash UK
        DATETIME created_at
        DATETIME expires_at "게스트 NULL"
    }
    SONGS {
        VARCHAR id PK
        VARCHAR title
        VARCHAR composer
        INT bpm
        INT duration_ms
    }
    CHARTS {
        VARCHAR id PK
        VARCHAR song_id FK
        VARCHAR instrument
        VARCHAR difficulty
        INT version
        INT total_notes
        VARCHAR file_path
    }
    PLAY_RECORDS {
        UUID id PK
        UUID user_id FK
        UUID play_id
        VARCHAR chart_id FK
        INT score
        DECIMAL accuracy "생성 열"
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
    BEST_RECORDS {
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

| 테이블 | 키/정책 |
|---|---|
| users | nickname UNIQUE (ASCII 대소문자 구분 없음), login_id UNIQUE (회원만), nickname 2~12자 |
| sessions | token_hash UNIQUE, user_id FK, 원문 토큰 저장 금지 |
| charts | UNIQUE(song_id, instrument, difficulty, version). 버전의 음표 수와 파일 경로는 불변 |
| play_records | UNIQUE(user_id, play_id). 악기/난이도는 chart FK에서 조회 |
| best_records | UNIQUE(user_id, song_id, instrument, difficulty). best_record_id FK + UNIQUE |

`instrument`, `difficulty`, `version` 각각에 UNIQUE를 걸지 않는다.
곡·악기·난이도·버전 조합이 유일해야 한다. 마찬가지로 BestRecords의
곡·악기·난이도 각각은 고유 키가 아니라 복합 키의 구성 요소다.

## API

- 기존 `POST /api/users`, `GET/PATCH /api/users/me` 유지. 게스트 응답에 `account_type`, `login_id` 추가.
- `POST /api/auth/signup`: nickname, login_id(영문 소문자/숫자/밑줄 4~20자), password(8~64자). 선택적으로 기존 게스트 Bearer 토큰을 전달하면 동일 사용자 ID로 전환하고 기존 게스트 세션을 폐기한다.
- `POST /api/auth/login`: login_id, password. 가입/로그인 응답은 user, access_token, token_type.
- `POST /api/auth/logout`: 현재 Bearer 세션 폐기, 204. 회원 비밀번호는 Argon2id 해시, 세션은 SHA-256 토큰 해시. 회원 세션 30일, 게스트 만료일 없음.
- `GET /api/songs`: items 배열의 각 곡과 악기/난이도별 최신 버전 악보. 악보 항목에는 chart_id, instrument, difficulty, total_notes, file_path가 있다.
- `POST /api/records`: 기존 요청 형식 유지. judgments 배열에 EXTRA 추가 가능. 응답에 song_id, extra_hits, is_max_combo, is_perfect_play, my_best 추가.
- `GET /api/records/me/bests?song_id=...`: 악기/난이도/곡별 최고 기록 목록. 기존 /me, /me/best와 /api/leaderboard에는 선택적 song_id 필터 추가. 생략하면 모두 전체 곡을 조회한다.
- 닉네임/로그인 ID 중복은 409, 존재하지 않는/만료/폐기된 토큰은 401, 잘못된 악보와 판정은 422.

## 점수와 최고 기록

100,000점 만점은 유지하고 등급 기준은 S ≥ 95,000, A ≥ 90,000, B ≥ 80,000,
C ≥ 70,000, D ≥ 60,000, F < 60,000으로 통일한다. 등급은 조회 시 점수에서 계산하므로
기존 저장 점수·정확도·게이지를 변경하지 않는다.

| 공통 인내심 | PERFECT | GREAT | GOOD | WRONG | MISS | EXTRA |
|---|---:|---:|---:|---:|---:|---:|
| 모든 난이도 | +2 | +1 | 0 | -8 | -10 | -2 |

초기 70, 최대 100. 게임 오버는 인내심이 0에 도달할 때이며 최종 게이지는 정수다.
EXTRA는 음표 판정 수/점수/콤보에 영향을 주지 않고 인내심만 감소시킨다.
EXTRA까지 포함한 발생 순서가 필요하며 게임 오버 또는 마지막 음표 뒤 이벤트는 거부한다.
프론트의 Judge와 Board에는 이 순서가 기록되며 API 전송 시 judgments만 보내고 extra_hits를 별도 제출하지 않는다.
EXTRA만으로 게임 오버한 경우도 저장한다.
현재는 판정 배열의 일관성을 계산할 뿐, 실제 키와 입력 시간을 검증하는 부정행위 방지는 아니다.

클리어 기록만 BestRecords에 반영한다. 최고 점수(동점이면 콤보, 먼저 저장된 시각, ID 순)
및 역대 최고 콤보, MAX COMBO/ PERFECT PLAY 달성 여부는 각각 독립 갱신.
MAX COMBO는 WRONG/MISS/EXTRA가 모두 0, PERFECT PLAY는 추가로 GREAT/GOOD이 모두 0.
랭킹은 BestRecords의 최고 점수 원본 PlayRecords를 기준으로 같은 순서를 사용한다.
기존 응답의 is_new_best는 같은 곡·난이도 전체 악기 중 최고 기록, is_new_instrument_best는 해당 악기 최고 기록이다.

## 악보 카탈로그와 배포

캐논 악보 12개는 `backend/app/data/catalog.json`에 있고 컨테이너가 시작할 때 등록한다.
0005가 악기 값에 timpani와 percussion을 추가한 뒤에 등록해야 하므로 이 파일은 CHART_CATALOG_PATH로 지정하지 않는다.
Docker 없이 실행하면 backend에서 `python -m alembic upgrade head` 다음에 `python -m app.services.catalog app/data/catalog.json`을 실행한다.
아래는 **형식 설명용 예시**이며 운영 데이터가 아니다.

```json
{
  "songs": [
    {"id":"example","title":"Example","composer":"Example","bpm":120,"duration_ms":10000}
  ],
  "charts": [
    {"id":"example-piano-easy-v1","song_id":"example","instrument":"piano","difficulty":"easy","version":1,"total_notes":10,"file_path":"scores/example-piano-easy-v1.json"}
  ]
}
```

- 실제 악보 JSON은 프론트의 `public/scores/` 등에 배치하고 manifest에는 정확한 파일 경로와 음표 수를 기록한다. 서버는 manifest만 검증하므로 파일/음표 수 일치 검증은 팀 통합 단계가 필요하다.
- 로컬: backend에서 `CHART_CATALOG_PATH=/absolute/path/catalog.json python -m alembic upgrade head`, 이어서 `python -m app.services.catalog /absolute/path/catalog.json`. 재등록은 동일 ID/내용일 경우만 허용하며 변경 시 새 chart ID와 version을 추가한다.
- Docker: 공식 manifest를 이미지 안에 포함하거나 볼륨으로 읽기 가능하게 제공한 뒤 backend 서비스 환경변수 CHART_CATALOG_PATH를 컨테이너 내부 경로로 설정한다. startup은 Alembic → 카탈로그 등록 → API 실행 순서.
- 0003 → 0004는 사용자 UUID, 게스트 토큰 해시, 기존 기록과 점수를 보존한다. 기존 중복 닉네임은 첫 등록 기준으로 유지하고 이후 중복만 _2 등 접미사를 붙인다. 기존 EXTRA가 기록되지 않았으므로 과거 기록의 EXTRA 0은 미확인 상태이고 메달을 소급 부여하지 않는다.
- 기존 기록의 chart_id/악기/난이도/음표 수/점수와 일치하는 manifest가 없다면 마이그레이션을 중단한다. 임의 보정·삭제 금지. 빈 기존 기록 DB는 manifest 없이 업그레이드 가능하지만 /api/songs는 비어 있다.
- **운영 기록 연동 전** 캠프 VM DB 백업/기존 레코드 확인, 정확한 manifest 준비, 프론트 가입/로그인/결과 저장 API 연동 및 Docker CI 확인이 필요하다. v2 데이터가 있는 경우 lossy downgrade를 막으므로 기존 deploy.py의 SQLite 스냅샷 복구를 사용한다.
- 외부 공개 서비스 수준의 로그인 요청 제한과 악성 클라이언트 방어는 후속 작업이다.

## 검증

`cd backend && python -m pytest -q`: 기존 및 신규 백엔드 테스트.
0004 업그레이드/스키마 비교, 레거시 데이터 보존/불일치 시 중단, 키/세션,
가입/전환/로그인/만료/로그아웃, 기록 재시도/동시성, 최고 기록 독립 갱신,
EXTRA, 악보 버전/불변 등록을 포함한다.
