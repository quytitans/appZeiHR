#!/usr/bin/env bash
# Deploy 1 môi trường với 1 tag image (cùng image cho dev và product):
#   deploy/deploy.sh dev                 # tag "main" = bản mới nhất trên nhánh main
#   deploy/deploy.sh product v1.0.0      # product chạy đúng tag đã thử ở dev
#   deploy/deploy.sh product sha-abc1234 # hoặc theo commit; quay lại bản cũ = chạy lại với tag cũ
set -euo pipefail

ENV_NAME="${1:-}"
case "$ENV_NAME" in dev|product) ;; *) echo "Dùng: $0 <dev|product> [image-tag]"; exit 1 ;; esac

ROOT=/opt/hkmedi
APP_DIR="$ROOT/app"
ENV_FILE="$ROOT/$ENV_NAME/.env"
[ -f "$ENV_FILE" ] || { echo "Chưa có $ENV_FILE - chạy deploy/setup-env.sh $ENV_NAME trước"; exit 1; }

if [ -n "${2:-}" ]; then
  sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$2/" "$ENV_FILE"
fi
TAG="$(grep '^IMAGE_TAG=' "$ENV_FILE" | cut -d= -f2)"

if [ "$ENV_NAME" = product ]; then
  echo "Backup DB product trước khi deploy..."
  "$APP_DIR/deploy/backup.sh" product
fi

COMPOSE=(docker compose -p "hkmedi-$ENV_NAME" -f "$APP_DIR/deploy/docker-compose.app.yml" --env-file "$ENV_FILE")
echo "Deploy $ENV_NAME với image tag: $TAG"
"${COMPOSE[@]}" pull
"${COMPOSE[@]}" up -d --remove-orphans

echo -n "Chờ backend sẵn sàng"
for _ in $(seq 1 60); do
  state="$(docker inspect -f '{{.State.Health.Status}}' "hkmedi-$ENV_NAME-backend-1" 2>/dev/null || true)"
  [ "$state" = healthy ] && { echo " -> OK"; docker image prune -f >/dev/null; exit 0; }
  echo -n "."; sleep 3
done
echo " -> CHƯA healthy. Xem log: ${COMPOSE[*]} logs --tail 80 backend"
exit 1
