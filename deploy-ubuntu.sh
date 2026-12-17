#!/usr/bin/env bash
set -euo pipefail

echo "========================================================"
echo "  AdScreen — Ubuntu 24.04 VPS Docker Installer"
echo "========================================================"

if [[ $EUID -ne 0 ]]; then
  echo "[!] กรุณารันสคริปต์นี้ด้วยสิทธิ์ sudo: sudo bash deploy-ubuntu.sh"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# 1. Install Docker Engine & Docker Compose plugin if missing
if ! command -v docker >/dev/null 2>&1; then
  echo "[1/4] กำลังติดตั้ง Docker Engine และ Docker Compose..."
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg openssl ufw

  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg

  # shellcheck disable=SC1091
  . /etc/os-release
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list

  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
else
  echo "[1/4] พบ Docker ติดตั้งอยู่แล้ว: $(docker --version)"
fi

# 2. Configure UFW Firewall safely (allow SSH, HTTP, HTTPS)
echo "[2/4] กำลังตั้งค่า Firewall (UFW) พอร์ต 22, 80, 443..."
if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
  ufw --force enable >/dev/null 2>&1 || true
fi

# 3. Prepare .env configuration
if [[ ! -f .env ]]; then
  echo "[3/4] กำลังสร้างไฟล์ตั้งค่า .env ..."
  read -r -p "กรอกโดเมนสำหรับเปิด HTTPS อัตโนมัติ (ถ้ายังไม่มีโดเมนให้กด Enter เพื่อใช้ IP): " INPUT_DOMAIN
  SITE_ADDR="${INPUT_DOMAIN:-:80}"

  read -r -p "ชื่อผู้ใช้ผู้ดูแล (ค่าเริ่มต้น: admin): " INPUT_USER
  ADMIN_USER="${INPUT_USER:-admin}"

  read -r -s -p "รหัสผ่านผู้ดูแล (เว้นว่างเพื่อสุ่มอัตโนมัติ): " INPUT_PASS
  echo ""
  if [[ -z "$INPUT_PASS" ]]; then
    ADMIN_PASSWORD="$(openssl rand -base64 14 | tr -dc 'A-Za-z0-9' | head -c 14)"
    AUTO_GEN_PASS="yes"
  else
    ADMIN_PASSWORD="$INPUT_PASS"
    AUTO_GEN_PASS="no"
  fi

  read -r -p "ตั้งรหัสป้องกันหน้าจอ Screen Key (ไม่บังคับ กด Enter เพื่อข้าม): " INPUT_KEY
  SESSION_SECRET="$(openssl rand -hex 32)"

  cat > .env <<EOF
SITE_ADDRESS=${SITE_ADDR}
HTTP_PORT=80
HTTPS_PORT=443
SITE_TITLE=ระบบจัดการหน้าจอโฆษณา
ADMIN_USER=${ADMIN_USER}
ADMIN_PASSWORD=${ADMIN_PASSWORD}
SESSION_SECRET=${SESSION_SECRET}
SCREEN_ACCESS_KEY=${INPUT_KEY}
MAX_UPLOAD_MB=250
TZ=Asia/Bangkok
EOF
  chmod 600 .env
else
  echo "[3/4] พบไฟล์ .env อยู่แล้ว จะใช้ค่าเดิม"
  AUTO_GEN_PASS="no"
fi

mkdir -p data uploads backups

# 4. Build and start containers
echo "[4/4] กำลัง Build และเปิดใช้งานเซิร์ฟเวอร์..."
docker compose up -d --build

# Display connection summary
SERVER_IP="$(curl -fsS --max-time 4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
# shellcheck disable=SC1091
source .env

if [[ "${SITE_ADDRESS}" == ":80" || "${SITE_ADDRESS}" == http://* ]]; then
  BASE_URL="http://${SERVER_IP}"
else
  BASE_URL="https://${SITE_ADDRESS}"
fi

echo ""
echo "========================================================"
echo "  ติดตั้งเสร็จสมบูรณ์!"
echo "========================================================"
echo "  หน้าผู้ดูแล (Admin) : ${BASE_URL}/admin"
echo "  หน้าจอโฆษณา (Player): ${BASE_URL}/screen"
echo "  ชื่อผู้ใช้           : ${ADMIN_USER}"
if [[ "${AUTO_GEN_PASS}" == "yes" ]]; then
  echo "  รหัสผ่าน (สุ่มให้)    : ${ADMIN_PASSWORD}"
  echo "  (กรุณาจดบันทึกไว้ หรือเปลี่ยนได้ที่หน้า Admin -> ระบบ & ความปลอดภัย)"
fi
echo "========================================================"
echo "คำสั่งดูแลระบบ:"
echo "  ดูสถานะ : docker compose ps"
echo "  ดู Log  : docker compose logs -f"
echo "  อัปเดต  : docker compose up -d --build"
echo "  สำรองข้อมูล: bash backup.sh"
echo "========================================================"
