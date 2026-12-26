#!/usr/bin/env bash
# Tạo cấu hình cho 1 môi trường trên VPS (chạy 1 lần / môi trường, chạy lại an toàn - không ghi đè):
#   deploy/setup-env.sh dev
#   deploy/setup-env.sh product
#
# - Sinh NGAY TRÊN SERVER: mật khẩu root MySQL (shared.env), SECRET_KEY, mật khẩu DB, mật khẩu admin ban đầu.
#   Không giá trị nào rời server, không in ra màn hình. Xem bằng: sudo cat /opt/hkmedi/<env>/.env
# - Tạo database hkmedi_<env> + user riêng trong MySQL dùng chung.
# - GOOGLE_* để trống: điền bằng cách truyền an toàn từ máy dev (DEPLOYMENT.md mục "Truyền .env lên server").
set -euo pipefail

ENV_NAME="${1:-}"
case "$ENV_NAME" in dev|product) ;; *) echo "Dùng: $0 <dev|product>"; exit 1 ;; esac

ROOT=/opt/hkmedi
APP_DIR="$ROOT/app"
ENV_DIR="$ROOT/$ENV_NAME"
ENV_FILE="$ENV_DIR/.env"
SHARED_ENV="$ROOT/shared.env"
DB_NAME="hkmedi_${ENV_NAME}"
DB_USER="hkmedi_${ENV_NAME}"
[ "$ENV_NAME" = product ] && DOMAIN="hkmedione.com" || DOMAIN="dev.hkmedione.com"

rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }

umask 077
mkdir -p "$ENV_DIR"

if [ ! -f "$SHARED_ENV" ]; then
  echo "MYSQL_ROOT_PASSWORD=$(rand 32)" > "$SHARED_ENV"
  echo "Đã tạo $SHARED_ENV (mật khẩu root MySQL)"
fi

if [ -f "$ENV_FILE" ]; then
  echo "$ENV_FILE đã có - giữ nguyên (không ghi đè)."
else
  DB_PASSWORD="$(rand 32)"
  cat > "$ENV_FILE" <<EOF
# HKMedi One - môi trường $ENV_NAME ($DOMAIN). Chỉ có trên server, quyền 600. KHÔNG đưa lên git.
APP_ENV=$ENV_NAME
ENV_FILE=$ENV_FILE
IMAGE_TAG=main
UVICORN_WORKERS=$([ "$ENV_NAME" = product ] && echo 2 || echo 1)

DATABASE_URL=mysql+pymysql://$DB_USER:$DB_PASSWORD@mysql:3306/$DB_NAME?charset=utf8mb4
DB_PASSWORD=$DB_PASSWORD
SECRET_KEY=$(rand 64)
ACCESS_TOKEN_EXPIRE_MINUTES=480
CORS_ORIGINS=https://$DOMAIN
# Mật khẩu ban đầu của tài khoản "admin" (chỉ dùng lúc tạo lần đầu) - đổi ngay sau lần đăng nhập đầu
ADMIN_INITIAL_PASSWORD=$(rand 20)
# Mật khẩu ban đầu của tài khoản nhân viên mới tạo (bắt đổi ở lần đăng nhập đầu)
DEFAULT_ACCOUNT_PASSWORD=Hk@1$(rand 10)

# --- Google Drive: điền bằng cách truyền an toàn từ máy dev ---
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
GOOGLE_OAUTH_REFRESH_TOKEN=
GOOGLE_SERVICE_ACCOUNT_FILE=
# Thư mục Drive RIÊNG của môi trường này (dev và product khác nhau)
GOOGLE_DRIVE_FOLDER_ID=
EOF
  echo "Đã tạo $ENV_FILE"
fi
chmod 600 "$ENV_FILE" "$SHARED_ENV"

# Tạo database + user (cần MySQL dùng chung đang chạy)
set -a; . "$SHARED_ENV"; . "$ENV_FILE"; set +a
docker compose -p hkmedi-shared -f "$APP_DIR/deploy/docker-compose.shared.yml" --env-file "$SHARED_ENV" up -d mysql >/dev/null
for _ in $(seq 1 60); do
  docker exec hkmedi-shared-mysql-1 mysqladmin ping -uroot -p"$MYSQL_ROOT_PASSWORD" --silent 2>/dev/null && break
  sleep 2
done
docker exec -i hkmedi-shared-mysql-1 mysql -uroot -p"$MYSQL_ROOT_PASSWORD" 2>/dev/null <<SQL
CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'%' IDENTIFIED BY '$DB_PASSWORD';
ALTER USER '$DB_USER'@'%' IDENTIFIED BY '$DB_PASSWORD';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'%';
FLUSH PRIVILEGES;
SQL
echo "Database $DB_NAME + user $DB_USER: sẵn sàng."
