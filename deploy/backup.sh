#!/usr/bin/env bash
# Sao lưu database: dump -> nén -> mã hóa -> đưa lên Google Drive (thư mục HKmediOne_Backup) -> xóa bản trên server.
#   deploy/backup.sh            # cả dev + product
#   deploy/backup.sh product
# Cron hằng ngày: 0 2 * * * /opt/hkmedi/app/deploy/backup.sh >> /opt/hkmedi/backups/backup.log 2>&1
#
# Mã hóa bằng khóa công khai deploy/backup-public.pem. Khóa riêng để mở KHÔNG nằm trên server / git: user giữ.
# Cách khôi phục và hạn giữ (14 ngày): DEPLOYMENT.md mục "Sao lưu".
# Drive lỗi: bản đã mã hóa ở lại /opt/hkmedi/backups, lần chạy sau tự gửi lại; lỗi hiện ở Nhật ký lỗi của app.
set -euo pipefail

ROOT=/opt/hkmedi
BACKUP_DIR="$ROOT/backups"
PUBLIC_KEY="$ROOT/app/deploy/backup-public.pem"
set -a; . "$ROOT/shared.env"; set +a
umask 077
mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.lock"
flock 9 # cron và deploy chạy trùng lúc thì chờ nhau

encrypt() { # stdin -> file $1; ghi tên tạm trước để không bao giờ gửi file dở dang
  openssl cms -encrypt -binary -aes-256-gcm -outform DER -out "$1.tmp" "$PUBLIC_KEY" &&
  mv "$1.tmp" "$1"
}

if [ $# -gt 0 ]; then envs=("$@"); else envs=(dev product); fi
for env in "${envs[@]}"; do
  db="hkmedi_${env}"
  backend="hkmedi-${env}-backend-1"
  docker exec hkmedi-shared-mysql-1 mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -N -e "SHOW DATABASES LIKE '$db'" 2>/dev/null | grep -q . || continue
  file="$BACKUP_DIR/${db}_$(date +%Y%m%d_%H%M%S).sql.gz.enc"
  if ! docker exec hkmedi-shared-mysql-1 mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" \
    --single-transaction --routines --no-tablespaces "$db" 2>/dev/null | gzip | encrypt "$file"; then
    rm -f "$file" "$file.tmp"
    echo "$(date '+%F %T') LỖI: không dump / mã hóa được $db"
    docker exec "$backend" python scripts/drive_backup.py fail "Không dump hoặc mã hóa được database $db" || true
    exit 1
  fi

  # Gồm cả bản lần trước chưa gửi được
  for pending in "$BACKUP_DIR/${db}"_*.sql.gz.enc; do
    if docker exec -i "$backend" python scripts/drive_backup.py upload "$(basename "$pending")" < "$pending"; then
      rm -f "$pending"
      echo "$(date '+%F %T') Đã đưa lên Drive: $(basename "$pending")"
    else
      echo "$(date '+%F %T') CHƯA đưa lên Drive được, giữ lại trên server: $pending"
    fi
  done
done
