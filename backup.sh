#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

BACKUP_DIR="${SCRIPT_DIR}/backups"
mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="${BACKUP_DIR}/ad-signage-backup-${STAMP}.tar.gz"

tar -czf "$ARCHIVE" data uploads .env 2>/dev/null || tar -czf "$ARCHIVE" data uploads

# Keep only the latest 14 backups
ls -1t "${BACKUP_DIR}"/ad-signage-backup-*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm -f

echo "[Backup] สำรองข้อมูลเรียบร้อย: ${ARCHIVE}"
