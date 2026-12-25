#!/usr/bin/env bash
# Backup database (nén) của 1 hoặc cả 2 môi trường vào /opt/hkmedi/backups, giữ 14 ngày.
#   deploy/backup.sh            # cả dev + product
#   deploy/backup.sh product
# Cron hằng ngày (đặt bởi bước cài server): 0 2 * * * deploy /opt/hkmedi/app/deploy/backup.sh
# LƯU Ý: bản backup nằm trên cùng VPS - mất VPS là mất theo. Cần chép thêm ra ngoài (Drive) - xem DEPLOYMENT.md.
set -euo pipefail

ROOT=/opt/hkmedi
BACKUP_DIR="$ROOT/backups"
KEEP_DAYS=14
set -a; . "$ROOT/shared.env"; set +a
umask 077
mkdir -p "$BACKUP_DIR"

if [ $# -gt 0 ]; then envs=("$@"); else envs=(dev product); fi
for env in "${envs[@]}"; do
  db="hkmedi_${env}"
  docker exec hkmedi-shared-mysql-1 mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -N -e "SHOW DATABASES LIKE '$db'" 2>/dev/null | grep -q . || continue
  file="$BACKUP_DIR/${db}_$(date +%Y%m%d_%H%M%S).sql.gz"
  docker exec hkmedi-shared-mysql-1 mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" \
    --single-transaction --routines --no-tablespaces "$db" 2>/dev/null | gzip > "$file"
  echo "Backup $db -> $file ($(du -h "$file" | cut -f1))"
done
find "$BACKUP_DIR" -name '*.sql.gz' -mtime +"$KEEP_DAYS" -delete
