# Docker 로컬 실행

Docker Compose v2에서 저장소 루트 기준으로 실행한다. Mac에서는 Docker Desktop을 먼저 실행한다.

```sh
docker compose config -q
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:8080/api/health
```

- http://localhost:8080 에서 게임을 연다. 브라우저는 같은 주소의 상대 경로 `/api/...`를 사용한다.
- Swagger UI: http://localhost:8080/api/docs, ReDoc: http://localhost:8080/api/redoc, OpenAPI JSON: http://localhost:8080/api/openapi.json. 운영 도메인에서도 같은 경로를 사용한다. Swagger에서 `POST /api/users`의 guest_token 또는 `POST /api/auth/login`의 access_token을 받은 뒤 Authorize에 토큰 원문을 입력하면 인증 API를 테스트할 수 있다. 게스트 토큰을 등록한 상태로 회원 가입하면 기존 게스트 계정을 전환하며, 새 계정 가입은 Authorize에서 토큰을 제거한 뒤 호출한다.
- nginx만 127.0.0.1에 공개한다. FastAPI의 8000번 포트는 Compose 내부 전용이다. 8080이 사용 중이면 실행 전에 `export ORCHESTRA_PORT=8081`을 설정한다.
- 백엔드는 시작할 때 Alembic을 실행한다. SQLite는 프로젝트별 orchestra-data 볼륨의 /data/orchestra.db에 저장한다. 기존 로컬 backend/orchestra.db와 backend/.env는 이미지에 포함하지 않는다.
- 백엔드는 시작할 때 `backend/app/data/catalog.json`의 곡과 악보를 등록한다. 등록한 악보는 바꿀 수 없다. 음표를 바꾸면 이 파일에 새 버전을 추가하고 `frontend/src/api/records.ts`의 VERSIONS도 올린다. 둘이 다르면 프론트 테스트가 실패한다.
- 브라우저용 모델과 음원, 악보 JSON은 frontend/public 아래 경로 그대로 제공된다. 새 리소스를 넣은 후 재빌드한다. 악보 이름이나 음원을 임의로 등록하지 않는다.

## 검증

```sh
python3 scripts/check_compose.py
```

별도 프로젝트와 임시 포트에서 빌드, 프록시, SPA 새로고침, 모델 두 개의 부분 요청, 게스트 생성 및 컨테이너 재생성 후 인증을 확인한다. public에서 찾지 못한 음원·JSON은 SKIP으로 표시한다. 종료 시 임시 프로젝트의 컨테이너와 볼륨만 정리한다.

## 운영 명령

```sh
docker compose logs --tail 100 backend nginx
docker compose exec backend python -m alembic current
docker compose down
```

기본 down은 DB 볼륨을 유지한다. 개발 DB를 보존하려면 down에 -v를 붙이지 않는다.
