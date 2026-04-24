#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────
#  Line Inbox — First-time production setup
#  รันบน Ubuntu/Debian server ที่ติด Docker + Docker Compose แล้ว
#
#  Usage:
#    chmod +x setup.sh
#    ./setup.sh
# ─────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# ── 0. ตรวจ .env ───────────────────────────────────────
if [[ ! -f .env ]]; then
  echo "❌  ไม่พบ .env — กรุณา copy และแก้ไขก่อน:"
  echo "    cp .env.example .env && nano .env"
  exit 1
fi
source .env

echo "🚀  เริ่ม setup สำหรับโดเมน: $DOMAIN"

# ── 1. สร้างโฟลเดอร์ SSL ─────────────────────────────
mkdir -p nginx/ssl

# ── 2. สร้าง self-signed cert ชั่วคราว (ให้ nginx start ได้ก่อน) ─
if [[ ! -f nginx/ssl/fullchain.pem ]]; then
  echo "🔐  สร้าง self-signed certificate ชั่วคราว..."
  openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
    -keyout nginx/ssl/privkey.pem \
    -out    nginx/ssl/fullchain.pem \
    -subj   "/CN=${DOMAIN}" 2>/dev/null
  echo "    ✅  Self-signed cert สร้างแล้ว"
fi

# ── 3. แทนที่ YOUR_DOMAIN ใน nginx config ─────────────
echo "⚙️   ตั้งค่า nginx สำหรับ $DOMAIN..."
sed -i "s/YOUR_DOMAIN/$DOMAIN/g" nginx/conf.d/app.conf

# ── 4. Build และ start services (ยกเว้น certbot) ──────
echo "🐳  Build Docker images..."
docker compose build --no-cache

echo "▶️   Start services..."
docker compose up -d nginx backend postgres

# รอ nginx พร้อม
echo "⏳  รอ nginx start..."
sleep 5

# ── 5. ขอ Let's Encrypt certificate จริง ─────────────
echo "🔒  ขอ SSL certificate จาก Let's Encrypt..."
docker compose run --rm certbot certbot certonly \
  --webroot \
  --webroot-path=/var/www/certbot \
  --email "admin@${DOMAIN}" \
  --agree-tos \
  --no-eff-email \
  -d "$DOMAIN"

# ── 6. Copy cert ไปยัง nginx ssl directory ────────────
echo "📋  Copy certificates..."
CERT_PATH="/etc/letsencrypt/live/${DOMAIN}"
docker compose run --rm certbot sh -c \
  "cp ${CERT_PATH}/fullchain.pem /etc/letsencrypt/fullchain.pem && \
   cp ${CERT_PATH}/privkey.pem  /etc/letsencrypt/privkey.pem"

# Mount path ใน container → host path
CONTAINER_CERT=$(docker compose run --rm certbot sh -c "cat /etc/letsencrypt/fullchain.pem")
echo "$CONTAINER_CERT" > nginx/ssl/fullchain.pem
docker compose run --rm certbot sh -c "cat /etc/letsencrypt/${DOMAIN}/privkey.pem" > nginx/ssl/privkey.pem 2>/dev/null || true

# ── 7. Reload nginx ด้วย cert จริง ───────────────────
echo "🔄  Reload nginx..."
docker compose exec nginx nginx -s reload

# ── 8. Start certbot renewal daemon ───────────────────
docker compose up -d certbot

# ── 9. Start frontend ─────────────────────────────────
docker compose up -d frontend

echo ""
echo "✅  Setup เสร็จสมบูรณ์!"
echo ""
echo "   🌐  https://${DOMAIN}"
echo "   📡  Webhook URL: https://${DOMAIN}/api/webhook/{channel_id}"
echo "   💚  Health check: https://${DOMAIN}/health"
echo ""
echo "📌  ขั้นตอนถัดไป:"
echo "   1. เพิ่ม OA Account: POST /api/oa"
echo "   2. ตั้ง Webhook URL ใน Line Developers Console"
echo "   3. สร้าง Agent account ใน database"
