#!/usr/bin/env bash
# prd(서버) 수동 배포. 서버 PC의 서비스용 clone 에서만 실행한다 (개발 폴더 X).
#   ./server/deploy.sh          새 커밋을 보여 주고, 확인(y) 받은 뒤 배포
#   ./server/deploy.sh -y       확인 없이 배포
# 순서: fetch → 변경 요약 → 새 버전을 임시 폴더에 풀어 테스트(Docker) → ff-only 병합 → 필요하면 재빌드 → 상태 확인 → 실패 시 되돌림
# 게임 파일(js/css/assets 등)만 바뀌면 재시작 없이 끝난다 (읽기 전용 마운트라 바로 반영, 브라우저는 Ctrl+F5).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BRANCH="${DEPLOY_BRANCH:-online}"
YES=0; [ "${1:-}" = "-y" ] && YES=1
cd "$ROOT"

die() { echo "중단: $*" >&2; exit 1; }
wait_healthy() {
  for _ in $(seq 1 30); do
    s="$(docker inspect -f '{{.State.Health.Status}}' war-game 2>/dev/null || echo none)"
    [ "$s" = healthy ] && return 0
    sleep 2
  done
  return 1
}
rebuild() { (cd "$ROOT/server" && docker compose up -d --build); }

[ -z "$(git status --porcelain --untracked-files=no)" ] || die "이 폴더에 수정된 파일이 있음. prd 폴더는 직접 고치지 않는다."
git fetch origin "$BRANCH"
OLD="$(git rev-parse HEAD)"
NEW="$(git rev-parse "origin/$BRANCH")"
[ "$OLD" != "$NEW" ] || { echo "이미 최신 ($(git rev-parse --short HEAD)). 할 일 없음."; exit 0; }
git merge-base --is-ancestor "$OLD" "$NEW" || die "origin/$BRANCH 가 현재 버전의 뒤가 아님(히스토리 갈림). 직접 확인 필요."

echo "== 새 커밋 =="
git log --oneline "$OLD..$NEW"
echo "== 바뀐 파일 =="
git diff --stat "$OLD" "$NEW" | tail -n 20
NEED_REBUILD=0
git diff --name-only "$OLD" "$NEW" | grep -Eq '^server/(src/|public/|Dockerfile|docker-compose\.yml|package(-lock)?\.json)' && NEED_REBUILD=1
[ "$NEED_REBUILD" = 1 ] && echo "→ 서버 코드가 바뀜: 재빌드·재시작 필요 (진행 중인 온라인 판이 끊김)" || echo "→ 게임 파일만 바뀜: 재시작 없음"

if [ "$YES" != 1 ]; then
  read -r -p "배포할까요? [y/N] " a
  [ "$a" = y ] || [ "$a" = Y ] || { echo "취소"; exit 0; }
fi

echo "== 테스트 (새 버전, 임시 폴더) =="
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
git archive "$NEW" | tar -x -C "$TMP"
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$TMP:/w" -w /w node:22-alpine sh -ec '
  (cd server && npm ci --silent && npm test)
  node tools/test.js
  node tools/online-test.js
' || die "테스트 실패. 배포하지 않음."

echo "== 적용 =="
git merge --ff-only "$NEW"
if [ "$NEED_REBUILD" = 1 ] || ! docker ps -q -f name=^war-game$ | grep -q .; then
  rebuild
  if ! wait_healthy; then
    echo "상태 확인 실패 → 이전 버전($OLD)으로 되돌림" >&2
    git reset --hard "$OLD"
    rebuild; wait_healthy || echo "되돌린 뒤에도 비정상: docker logs war-game 확인" >&2
    exit 1
  fi
fi
echo "완료: $(git rev-parse --short HEAD)"
