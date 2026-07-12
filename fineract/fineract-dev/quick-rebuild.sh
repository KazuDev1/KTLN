#!/bin/bash
# Script: Quick rebuild Fineract (Safe & Fast)
# Usage: ./quick-rebuild.sh

set -e

echo "Bắt đầu Rebuild Fineract..."

# 1. Dừng container cũ
echo "Dừng container..."
docker-compose stop fineract 2>/dev/null || true
docker-compose rm -f fineract 2>/dev/null || true

# 2. Build image (Viết trên 1 dòng để tránh lỗi cú pháp bash)
echo "Đang Compile và Build Docker Image..."
./gradlew clean :fineract-provider:jibDockerBuild -x test -D"jib.to.image=fineract-local:dev" -D"jib.to.tags=latest" -PcompileArgs="-nowarn"

echo "Build thành công!"

# 3. Khởi động lại
echo "Khởi động lại Container..."
docker-compose up -d

# 4. Logs
echo "Đang mở logs..."
sleep 2
docker-compose logs -f fineract