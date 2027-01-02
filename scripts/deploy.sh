#!/usr/bin/env bash
# VM에서 1분마다 실행된다. main의 최신 커밋이 CI를 통과했으면 배포하고, 실패하면 직전 버전으로 되돌린다.
#   bash scripts/deploy.sh          새 커밋이 있을 때만 배포
#   bash scripts/deploy.sh --retry  실패로 기록된 커밋도 다시 시도
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BRANCH="${DEPLOY_BRANCH:-main}"
CI_WORKFLOW="ci.yml"
STATE="$ROOT/.deploy"
MAX_BUILD_ATTEMPTS=3
KEEP_BACKUPS=10

log() { echo "[deploy] $*"; }
short() { echo "${1:0:7}"; }

# 최신 CI 실행 상태를 success / pending / failure / none 중 하나로 출력한다.
ci_state() {
  local slug
  slug="$(git remote get-url origin | sed -E 's#^(https://github\.com/|git@github\.com:)##; s#\.git$##')"
  curl -fsS --max-time 20 -H "Accept: application/vnd.github+json" \
    "https://api.github.com/repos/$slug/actions/workflows/$CI_WORKFLOW/runs?head_sha=$1&branch=$BRANCH&event=push&per_page=1" |
    python3 -c '
import json, sys
runs = json.load(sys.stdin)["workflow_runs"]
if not runs: print("none")
elif runs[0]["status"] != "completed": print("pending")
else: print("success" if runs[0]["conclusion"] == "success" else "failure")'
}

# 백엔드 이미지 안에서 DB 볼륨을 다룬다. sqlite3 backup API라 실행 중에도 일관된 사본이 나온다.
db_python() { docker compose run --rm --no-deps -T backend python - "$@"; }

backup_db() {
  db_python "$1" "$KEEP_BACKUPS" <<'PY'
import pathlib, sqlite3, sys
name, keep = sys.argv[1], int(sys.argv[2])
db, folder = pathlib.Path("/data/orchestra.db"), pathlib.Path("/data/backups")
if db.exists():
    folder.mkdir(exist_ok=True)
    src, dst = sqlite3.connect(db), sqlite3.connect(folder / name)
    src.backup(dst)
    dst.close()
    for old in sorted(folder.glob("*.db"))[:-keep]:
        old.unlink()
PY
}

# 실패한 버전이 마이그레이션을 적용했을 때만 백업으로 되돌린다. 아니면 기록을 그대로 둔다.
restore_db_if_migrated() {
  db_python "$1" <<'PY'
import pathlib, sqlite3, sys
db, backup = pathlib.Path("/data/orchestra.db"), pathlib.Path("/data/backups") / sys.argv[1]
def version(con):
    try:
        return con.execute("SELECT version_num FROM alembic_version").fetchall()
    except sqlite3.OperationalError:
        return None
if backup.exists():
    src, dst = sqlite3.connect(backup), sqlite3.connect(db)
    if version(src) != version(dst):
        src.backup(dst)
        print("[deploy] DB를 배포 전 백업으로 복원함:", backup.name)
PY
}

start() { docker compose up -d --remove-orphans --wait --wait-timeout 180; }

rollback() {
  local previous="$1" backup="$2"
  if [ -z "$previous" ]; then
    log "되돌릴 이전 배포가 없음. docker compose logs 로 원인을 확인할 것"
    return 1
  fi
  log "$(short "$previous")(으)로 되돌림"
  git checkout -q --detach "$previous" && docker compose build &&
    docker compose stop backend && restore_db_if_migrated "$backup" && start
}

main() {
  cd "$ROOT" || exit 1
  mkdir -p "$STATE"
  exec 9>"$STATE/lock"
  flock -n 9 || { log "다른 배포가 진행 중"; exit 0; }

  local target previous failed_sha="" attempts=0 state backup
  git fetch -q origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" || { log "git fetch 실패"; exit 1; }
  target="$(git rev-parse "refs/remotes/origin/$BRANCH")" || exit 1
  previous="$(cat "$STATE/current" 2>/dev/null || true)"
  [ "$target" = "$previous" ] && exit 0

  [ "${1:-}" = "--retry" ] && rm -f "$STATE/failed"
  [ -f "$STATE/failed" ] && read -r failed_sha attempts <"$STATE/failed"
  [ "$failed_sha" = "$target" ] || attempts=0
  [ "$attempts" -ge "$MAX_BUILD_ATTEMPTS" ] && exit 0

  state="$(ci_state "$target")" || { log "CI 상태를 확인하지 못함. 다음 주기에 다시 시도"; exit 0; }
  if [ "$state" != success ]; then
    log "$(short "$target") 대기: CI 상태 $state"
    exit 0
  fi

  log "$(short "$target") 배포 시작"
  backup="$(date -u +%Y%m%dT%H%M%SZ)-$(short "$target").db"
  # 여기까지는 실행 중인 서비스를 건드리지 않는다. 일시적인 오류일 수 있어 몇 번 더 시도한다.
  if ! { git checkout -q --detach "$target" && docker compose build && backup_db "$backup"; }; then
    attempts=$((attempts + 1))
    echo "$target $attempts" >"$STATE/failed"
    [ -n "$previous" ] && git checkout -q --detach "$previous"
    log "준비 실패 ($attempts/$MAX_BUILD_ATTEMPTS). 기존 서비스는 그대로 실행 중"
    exit 1
  fi

  if ! start; then
    docker compose logs --tail 60
    echo "$target $MAX_BUILD_ATTEMPTS" >"$STATE/failed"
    rollback "$previous" "$backup" && log "되돌리기 완료" || log "되돌리기 실패. 직접 확인 필요"
    exit 1
  fi

  echo "$target" >"$STATE/current"
  rm -f "$STATE/failed"
  docker image prune -f --filter "label=com.docker.compose.project=$(docker compose config --format json |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["name"])')" >/dev/null
  log "$(short "$target") 배포 완료"
}

# checkout이 이 파일을 바꿔도 안전하도록 전체를 읽은 뒤 실행하고 바로 끝낸다.
main "$@"; exit
