#!/bin/bash
#
# Script: Build Fineract và chạy Docker với code mới
# Usage: ./build-and-run-docker.sh [method]
# Methods: jib (default) hoặc dockerfile
#

set -e

METHOD="${1:-jib}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"

echo "=========================================="
echo "  BUILD VÀ CHẠY FINERACT VỚI DOCKER"
echo "=========================================="
echo ""
echo "Method: $METHOD"
echo "Compose file: $COMPOSE_FILE"
echo ""

# Kiểm tra Docker
if ! command -v docker &> /dev/null; then
    echo "❌ Docker chưa được cài đặt!"
    exit 1
fi

if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
    echo "❌ Docker Compose chưa được cài đặt!"
    exit 1
fi

# Sử dụng docker compose (v2) hoặc docker-compose (v1)
if docker compose version &> /dev/null; then
    DOCKER_COMPOSE="docker compose"
else
    DOCKER_COMPOSE="docker-compose"
fi

echo "✓ Docker đã sẵn sàng"
echo ""

# Bước 1: Dừng containers hiện tại
echo "=========================================="
echo "BƯỚC 1: Dừng containers hiện tại"
echo "=========================================="
$DOCKER_COMPOSE -f $COMPOSE_FILE stop fineract 2>/dev/null || true
$DOCKER_COMPOSE -f $COMPOSE_FILE rm -f fineract 2>/dev/null || true
echo "✓ Đã dừng containers cũ"
echo ""

# Bước 2: Build Fineract
echo "=========================================="
echo "BƯỚC 2: Build Fineract"
echo "=========================================="

if [ "$METHOD" = "jib" ]; then
    echo "Sử dụng JIB để build Docker image..."
    echo "Lệnh: ./gradlew :fineract-provider:jibDockerBuild -x test"
    echo ""
    
    # Build với JIB (nhanh hơn, không cần Dockerfile)
    ./gradlew :fineract-provider:jibDockerBuild -x test \
        -D"jib.to.image=fineract-local:dev" \
        -D"jib.to.tags=latest"
    
    IMAGE_NAME="fineract-local:dev"
    
elif [ "$METHOD" = "dockerfile" ]; then
    echo "Sử dụng Dockerfile để build Docker image..."
    echo "Lệnh: docker build -t fineract-local:dev ."
    echo ""
    
    # Build với Dockerfile
    docker build --no-cache -t fineract-local:dev .
    
    IMAGE_NAME="fineract-local:dev"
    
else
    echo "❌ Method không hợp lệ: $METHOD"
    echo "Sử dụng: jib hoặc dockerfile"
    exit 1
fi

echo ""
echo "✓ Đã build Docker image: $IMAGE_NAME"
echo ""

# Bước 3: Cập nhật docker-compose để sử dụng image mới
echo "=========================================="
echo "BƯỚC 3: Cập nhật cấu hình"
echo "=========================================="

# Kiểm tra xem docker-compose.yml có sử dụng build hay image
if grep -q "image:.*fineract-local:dev" $COMPOSE_FILE 2>/dev/null || \
   grep -q "build:" $COMPOSE_FILE 2>/dev/null; then
    echo "✓ Docker Compose đã được cấu hình đúng"
else
    echo "⚠ Cảnh báo: Kiểm tra lại cấu hình image trong $COMPOSE_FILE"
    echo "  Đảm bảo sử dụng: image: fineract-local:dev"
fi
echo ""

# Bước 4: Khởi động containers
echo "=========================================="
echo "BƯỚC 4: Khởi động containers"
echo "=========================================="

# Đảm bảo database đang chạy
echo "Kiểm tra database..."
$DOCKER_COMPOSE -f $COMPOSE_FILE up -d db 2>/dev/null || true

# Đợi database sẵn sàng
echo "Đợi database khởi động (10 giây)..."
sleep 10

# Khởi động Fineract
echo "Khởi động Fineract..."
$DOCKER_COMPOSE -f $COMPOSE_FILE up -d fineract

echo ""
echo "✓ Đã khởi động containers"
echo ""

# Bước 5: Kiểm tra logs
echo "=========================================="
echo "BƯỚC 5: Kiểm tra logs"
echo "=========================================="
echo "Đang xem logs (Ctrl+C để dừng)..."
echo ""

# Hiển thị logs trong 30 giây
timeout 30 $DOCKER_COMPOSE -f $COMPOSE_FILE logs -f fineract 2>/dev/null || \
    $DOCKER_COMPOSE -f $COMPOSE_FILE logs fineract | tail -50

echo ""
echo "=========================================="
echo "  HOÀN TẤT!"
echo "=========================================="
echo ""
echo "Fineract đang chạy tại:"
echo "  - HTTP:  http://localhost:8080/fineract-provider"
echo "  - HTTPS: https://localhost:8443/fineract-provider"
echo ""
echo "Kiểm tra health:"
echo "  curl http://localhost:8080/fineract-provider/actuator/health"
echo ""
echo "Xem logs:"
echo "  $DOCKER_COMPOSE -f $COMPOSE_FILE logs -f fineract"
echo ""
echo "Dừng containers:"
echo "  $DOCKER_COMPOSE -f $COMPOSE_FILE down"
echo ""

