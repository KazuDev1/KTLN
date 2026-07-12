# Hướng dẫn Deploy Database lên Cloud

## Tổng quan

Hướng dẫn này sẽ giúp bạn chuyển từ database local (Docker) sang cloud database (AWS RDS, Google Cloud SQL, Azure Database, hoặc bất kỳ cloud database nào).

---

## Bước 1: Chuẩn bị Cloud Database

### 1.1. Tạo Cloud Database Instance

Chọn một trong các nhà cung cấp:

#### AWS RDS (MariaDB/MySQL)
```bash
# Tạo RDS instance qua AWS Console hoặc CLI
aws rds create-db-instance \
  --db-instance-identifier fineract-db \
  --db-instance-class db.t3.micro \
  --engine mariadb \
  --engine-version 11.4 \
  --master-username admin \
  --master-user-password YOUR_SECURE_PASSWORD \
  --allocated-storage 20 \
  --storage-type gp2 \
  --vpc-security-group-ids sg-xxxxx \
  --db-subnet-group-name default \
  --backup-retention-period 7 \
  --multi-az false \
  --publicly-accessible true
```

#### Google Cloud SQL (MySQL)
```bash
# Tạo Cloud SQL instance
gcloud sql instances create fineract-db \
  --database-version=MYSQL_8_0 \
  --tier=db-f1-micro \
  --region=asia-southeast1 \
  --root-password=YOUR_SECURE_PASSWORD
```

#### Azure Database for MySQL
```bash
# Tạo Azure MySQL Flexible Server
az mysql flexible-server create \
  --resource-group myResourceGroup \
  --name fineract-db \
  --location southeastasia \
  --admin-user admin \
  --admin-password YOUR_SECURE_PASSWORD \
  --sku-name Standard_B1ms \
  --version 8.0.21
```

### 1.2. Lấy thông tin kết nối

Sau khi tạo database, lấy các thông tin sau:
- **Host/Endpoint**: `your-db-instance.xxxxx.rds.amazonaws.com` (ví dụ)
- **Port**: `3306` (mặc định cho MariaDB/MySQL)
- **Database Name**: `fineract_tenants` (hoặc tên bạn muốn)
- **Username**: `admin` (hoặc username bạn đã tạo)
- **Password**: `YOUR_SECURE_PASSWORD`
- **SSL**: Có thể yêu cầu SSL connection

### 1.3. Cấu hình Network Security

**QUAN TRỌNG**: Cho phép IP của server Fineract truy cập database:

- **AWS RDS**: Thêm IP vào Security Group
- **Google Cloud SQL**: Thêm IP vào Authorized Networks
- **Azure**: Thêm IP vào Firewall Rules

---

## Bước 2: Tạo file cấu hình Cloud Database

### 2.1. Tạo file env mới cho cloud database

Tạo file: `config/docker/env/fineract-cloud-db.env`

```bash
# Cloud Database Configuration
# Thay thế các giá trị sau bằng thông tin database cloud của bạn

# Database Connection
FINERACT_HIKARI_DRIVER_SOURCE_CLASS_NAME=org.mariadb.jdbc.Driver
# Format: jdbc:mariadb://HOST:PORT/DATABASE_NAME
FINERACT_HIKARI_JDBC_URL=jdbc:mariadb://your-db-host.cloud-provider.com:3306/fineract_tenants

# Database Credentials
FINERACT_HIKARI_USERNAME=admin
FINERACT_HIKARI_PASSWORD=YOUR_SECURE_PASSWORD_HERE

# Connection Pool Settings (tăng cho cloud database)
FINERACT_HIKARI_MINIMUM_IDLE=5
FINERACT_HIKARI_MAXIMUM_POOL_SIZE=20
FINERACT_HIKARI_IDLE_TIMEOUT=600000
FINERACT_HIKARI_CONNECTION_TIMEOUT=30000

# SSL Configuration (nếu cloud database yêu cầu SSL)
# Uncomment và cấu hình nếu cần
# FINERACT_HIKARI_JDBC_URL=jdbc:mariadb://your-db-host.cloud-provider.com:3306/fineract_tenants?useSSL=true&requireSSL=true&trustServerCertificate=true

# Default Tenant Database Configuration
FINERACT_DEFAULT_TENANTDB_HOSTNAME=your-db-host.cloud-provider.com
FINERACT_DEFAULT_TENANTDB_PORT=3306
FINERACT_DEFAULT_TENANTDB_UID=admin
FINERACT_DEFAULT_TENANTDB_PWD=YOUR_SECURE_PASSWORD_HERE
FINERACT_DEFAULT_TENANTDB_NAME=fineract_default
FINERACT_DEFAULT_TENANTDB_IDENTIFIER=default
FINERACT_DEFAULT_TENANTDB_DESCRIPTION=Default Cloud Tenant
FINERACT_DEFAULT_TENANTDB_TIMEZONE=Asia/Ho_Chi_Minh
```

### 2.2. Ví dụ cho các nhà cung cấp khác nhau

#### AWS RDS MariaDB
```bash
FINERACT_HIKARI_JDBC_URL=jdbc:mariadb://fineract-db.xxxxx.ap-southeast-1.rds.amazonaws.com:3306/fineract_tenants?useSSL=true&requireSSL=true
FINERACT_HIKARI_USERNAME=admin
FINERACT_HIKARI_PASSWORD=YourSecurePassword123!
```

#### Google Cloud SQL
```bash
FINERACT_HIKARI_JDBC_URL=jdbc:mariadb:///fineract_tenants?cloudSqlInstance=PROJECT_ID:REGION:fineract-db&socketFactory=com.google.cloud.sql.mariadb.SocketFactory
FINERACT_HIKARI_USERNAME=root
FINERACT_HIKARI_PASSWORD=YourSecurePassword123!
```

#### Azure Database for MySQL
```bash
FINERACT_HIKARI_JDBC_URL=jdbc:mariadb://fineract-db.mysql.database.azure.com:3306/fineract_tenants?useSSL=true&requireSSL=true
FINERACT_HIKARI_USERNAME=admin@fineract-db
FINERACT_HIKARI_PASSWORD=YourSecurePassword123!
```

---

## Bước 3: Cập nhật docker-compose.yml

### 3.1. Loại bỏ service db local

Mở file `docker-compose.yml` và:

1. **Comment hoặc xóa service `db`**:
```yaml
# db:
#   extends:
#     file: ./config/docker/compose/mariadb.yml
#     service: mariadb
#   restart: always
```

2. **Cập nhật service `fineract`**:
   - Xóa `depends_on: db`
   - Thay đổi `env_file` để sử dụng cloud database config

### 3.2. docker-compose.yml mới (mẫu)

```yaml
services:
  # Database service đã được loại bỏ - sử dụng cloud database

  # Keycloak OAuth Server
  keycloak:
    image: quay.io/keycloak/keycloak:26.2.5
    container_name: keycloak-oauth
    restart: always
    environment:
      KC_BOOTSTRAP_ADMIN_USERNAME: admin
      KC_BOOTSTRAP_ADMIN_PASSWORD: admin
      KC_HOSTNAME_STRICT: "false"
      KC_HOSTNAME_STRICT_HTTPS: "false"
      KC_HOSTNAME: "118.69.41.95"
      KC_HOSTNAME_PORT: "9000"
      KC_SPI_CORS_ENABLED: "false"
    ports:
      - "9000:8080"
    command: start-dev

  fineract:
    build: .
    image: fineract-local:dev
    restart: always
    ports:
      - "8080:8080"
      - "8443:8443"
    depends_on:
      # Xóa depends_on db vì không còn local database
      keycloak:
        condition: service_started
    env_file:
      - ./config/docker/env/fineract.env
      - ./config/docker/env/fineract-common.env
      - ./config/docker/env/fineract-cloud-db.env  # Thay đổi từ fineract-mariadb.env
      - ./config/docker/env/fineract-oauth.env
      - ./config/docker/env/fineract-oauth-provider.env
      - ./config/docker/env/fineract-oauth-resource-server.env
    environment:
      # ... các cấu hình khác giữ nguyên ...
      FINERACT_SECURITY_BASICAUTH_ENABLED: "false"
      FINERACT_SECURITY_OAUTH_ENABLED: "true"
      # ... rest of config ...
```

---

## Bước 4: Tạo database và schema

### 4.1. Kết nối đến cloud database

```bash
# Sử dụng MySQL client hoặc công cụ quản lý database
mysql -h your-db-host.cloud-provider.com \
  -u admin \
  -p \
  -P 3306
```

### 4.2. Tạo database

```sql
-- Tạo database cho tenants
CREATE DATABASE IF NOT EXISTS fineract_tenants CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Tạo database cho default tenant
CREATE DATABASE IF NOT EXISTS fineract_default CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Kiểm tra
SHOW DATABASES;
```

### 4.3. Migration sẽ tự động chạy

Fineract sẽ tự động chạy Liquibase migration khi khởi động lần đầu, tạo tất cả các bảng cần thiết bao gồm:
- `m_credit_scorecard_feature`
- `m_credit_scorecard`
- Và tất cả các bảng khác

---

## Bước 5: Test kết nối

### 5.1. Test từ server

```bash
# Test kết nối từ server đến cloud database
mysql -h your-db-host.cloud-provider.com \
  -u admin \
  -p \
  -e "SELECT 1"
```

### 5.2. Test từ container

```bash
# Vào container Fineract
docker exec -it fineract-1 bash

# Test kết nối (nếu có mysql client trong container)
mysql -h your-db-host.cloud-provider.com \
  -u admin \
  -p \
  -e "SELECT 1"
```

### 5.3. Kiểm tra logs

```bash
# Xem logs Fineract để kiểm tra kết nối database
docker-compose logs fineract | grep -i "database\|connection\|liquibase"

# Hoặc xem toàn bộ logs
docker-compose logs -f fineract
```

---

## Bước 6: Deploy và khởi động

### 6.1. Dừng services cũ

```bash
cd /home/movi/mobile-wallet/fineract

# Dừng tất cả services
docker-compose down

# Xóa container db local (nếu không cần nữa)
docker-compose rm -f db
```

### 6.2. Khởi động với cloud database

```bash
# Build lại image (nếu cần)
./gradlew :fineract-provider:jibDockerBuild -x test \
  -D"jib.to.image=fineract-local:dev"

# Khởi động services
docker-compose up -d

# Xem logs
docker-compose logs -f fineract
```

### 6.3. Kiểm tra migration

```bash
# Kiểm tra migration đã chạy
docker-compose logs fineract | grep -i "liquibase\|migration\|credit_scorecard"

# Kiểm tra bảng đã được tạo
mysql -h your-db-host.cloud-provider.com \
  -u admin \
  -p \
  fineract_default \
  -e "SHOW TABLES LIKE 'm_credit_scorecard%';"
```

---

## Bước 7: Backup và Security

### 7.1. Backup Strategy

**Cloud databases thường có auto-backup**, nhưng bạn nên:

1. **Enable automated backups** trong cloud console
2. **Test restore process** định kỳ
3. **Export dữ liệu** định kỳ:
```bash
mysqldump -h your-db-host.cloud-provider.com \
  -u admin \
  -p \
  fineract_tenants > backup_$(date +%Y%m%d).sql
```

### 7.2. Security Best Practices

1. **Sử dụng SSL/TLS**:
   - Enable SSL trong JDBC URL
   - Upload SSL certificate nếu cần

2. **Strong Passwords**:
   - Sử dụng password mạnh (ít nhất 16 ký tự)
   - Rotate password định kỳ

3. **Network Security**:
   - Chỉ cho phép IP của Fineract server
   - Sử dụng VPC/Private Network nếu có thể
   - Không expose database ra internet nếu không cần

4. **Access Control**:
   - Tạo user riêng cho Fineract (không dùng root)
   - Chỉ cấp quyền cần thiết

---

## Troubleshooting

### Lỗi: Connection timeout

**Nguyên nhân**: Firewall chưa cho phép IP của server

**Giải pháp**:
- Kiểm tra Security Group/Firewall Rules
- Thêm IP của Fineract server vào whitelist

### Lỗi: Access denied

**Nguyên nhân**: Username/password sai hoặc user không có quyền

**Giải pháp**:
- Kiểm tra lại credentials trong `fineract-cloud-db.env`
- Kiểm tra user có quyền truy cập database không

### Lỗi: SSL required

**Nguyên nhân**: Cloud database yêu cầu SSL nhưng chưa cấu hình

**Giải pháp**:
- Thêm `?useSSL=true&requireSSL=true` vào JDBC URL
- Hoặc disable SSL requirement trong cloud database settings (không khuyến nghị)

### Lỗi: Database doesn't exist

**Nguyên nhân**: Database chưa được tạo

**Giải pháp**:
- Tạo database thủ công (xem Bước 4)
- Hoặc để Fineract tự tạo (nếu có quyền)

---

## Checklist

- [ ] Cloud database instance đã được tạo
- [ ] Network security đã được cấu hình (IP whitelist)
- [ ] File `fineract-cloud-db.env` đã được tạo với thông tin đúng
- [ ] `docker-compose.yml` đã được cập nhật (xóa service db, thay env file)
- [ ] Database `fineract_tenants` và `fineract_default` đã được tạo
- [ ] Test kết nối thành công
- [ ] Fineract container khởi động thành công
- [ ] Migration đã chạy (kiểm tra logs)
- [ ] Test API endpoints hoạt động bình thường
- [ ] Backup strategy đã được thiết lập

---

## Lưu ý quan trọng

1. **Không commit file chứa password** vào Git
   - Thêm `fineract-cloud-db.env` vào `.gitignore`
   - Sử dụng environment variables hoặc secrets management

2. **Cost Management**:
   - Monitor database usage
   - Tối ưu instance size
   - Sử dụng reserved instances nếu có thể

3. **Performance**:
   - Cloud database có thể có latency cao hơn local
   - Tăng connection pool size nếu cần
   - Monitor query performance

4. **Migration từ Local sang Cloud**:
   - Export data từ local database
   - Import vào cloud database
   - Test kỹ trước khi chuyển production

---

## Tài liệu tham khảo

- [AWS RDS Documentation](https://docs.aws.amazon.com/rds/)
- [Google Cloud SQL Documentation](https://cloud.google.com/sql/docs)
- [Azure Database for MySQL Documentation](https://docs.microsoft.com/azure/mysql/)
- [Fineract Database Configuration](https://fineract.apache.org/)

