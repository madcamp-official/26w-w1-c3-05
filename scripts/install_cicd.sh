#!/usr/bin/env bash
# Run on the camp Linux VM as the non-root deployment user, after merge to main.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
fail() { echo "설치 중단: $*" >&2; exit 1; }
[[ "$(id -u)" != 0 ]] || fail "일반 사용자로 실행하세요."
# Restrict paths used in systemd unit interpolation (including % specifiers).
[[ "$ROOT" =~ ^/[a-zA-Z0-9_./-]+$ ]] || fail "공백이나 특수문자가 없는 경로를 사용하세요."
for tool in docker python3 git systemctl sudo; do
    command -v "$tool" >/dev/null || fail "$tool 설치 필요"
done
if systemctl is-active --quiet madchestra-deploy.timer; then
    fail "이전 자동 배포 타이머(madchestra-deploy.timer)가 실행 중입니다. 운영 담당자가 중지한 뒤 재시도하세요."
fi
[[ -f compose.yaml ]] || fail "main에 배포 변경사항이 병합되었는지 확인하세요."
docker compose version >/dev/null
docker info >/dev/null || fail "Docker 데몬에 접근할 권한이 필요합니다."
[[ -z "$(git status --porcelain)" ]] || fail "배포용 클론에 커밋하지 않은 변경이 있습니다."

PROJECT="${DEPLOY_PROJECT:-$(docker compose config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["name"])')}"
PORT="${ORCHESTRA_PORT:-8080}"
[[ "$PROJECT" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || fail "잘못된 Compose 프로젝트 이름"
[[ "$PORT" =~ ^[0-9]{4,5}$ ]] && (( 10#$PORT >= 1024 && 10#$PORT <= 65535 )) || fail "잘못된 포트"
USER_NAME="$(id -un)"
PYTHON="$(command -v python3)"
[[ "$PYTHON" =~ ^/[a-zA-Z0-9_./-]+$ ]] || fail "지원하지 않는 Python 경로"
[[ "$USER_NAME" =~ ^[a-zA-Z0-9_-]+$ ]] || fail "지원하지 않는 사용자 이름"

# Keep the controller outside release worktrees so an interrupted Git operation
# or a bad application release cannot remove the systemd entrypoint.
sudo install -D -m 0644 scripts/deploy.py /usr/local/libexec/madchestra-deploy.py
sudo tee /etc/systemd/system/madchestra-cicd.service >/dev/null <<UNIT
[Unit]
Description=MADchestra pull-based deployment
Wants=network-online.target docker.service
After=network-online.target docker.service

[Service]
Type=oneshot
User=$USER_NAME
WorkingDirectory=$ROOT
ExecStart=$PYTHON /usr/local/libexec/madchestra-deploy.py --repo $ROOT --project $PROJECT --port $PORT
TimeoutStartSec=45min
UNIT

sudo tee /etc/systemd/system/madchestra-cicd.timer >/dev/null <<'UNIT'
[Unit]
Description=Poll GitHub for a CI-approved main release

[Timer]
OnBootSec=30s
OnActiveSec=10s
OnUnitInactiveSec=60s
AccuracySec=5s

[Install]
WantedBy=timers.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now madchestra-cicd.timer
echo "등록 완료 (project=$PROJECT, port=$PORT)"
echo "확인: journalctl -u madchestra-cicd.service -f"
