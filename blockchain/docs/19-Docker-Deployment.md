# 19. Docker Deployment: chạy Fabric local an toàn

## Mục tiêu local

Docker giúp tái tạo CA, peer, orderer, CouchDB và chaincode runtime nhất quán. Nó không làm network production-ready tự động.

```text
docker compose up
  -> CA/identities
  -> orderer + peer + couchdb
  -> channel join
  -> chaincode lifecycle
  -> NestJS gateway integration
```

## Quy tắc compose

- Dùng named volume cho ledger/CouchDB; biết rõ `down -v` sẽ xóa local state.
- Không mount production private key vào container không cần nó.
- Healthcheck peer/orderer/CouchDB trước script lifecycle.
- Pin version image/tooling; ghi README bootstrap lặp lại được.

## So sánh NestJS Docker

NestJS container thường stateless, build image rồi scale. Peer/orderer giữ protocol data/certificate; restart/volume/network DNS ảnh hưởng ledger operation. Vì vậy không dùng `docker system prune` tùy tiện trên môi trường có data quan trọng.

## P2P local workflow

1. Start Fabric compose độc lập với backend compose.
2. Export connection profile và service identity path vào untracked backend `.env`.
3. Start backend, enable `LEDGER_PROVIDER=fabric` sau khi CRUD smoke test pass.
4. Giữ `development`/mock adapter để test domain không phụ thuộc Docker.

## Lỗi thường gặp

- Certificate hostname/TLS mismatch do sai Docker DNS.
- Chaincode container không reach peer network.
- Restart peer với empty volume làm mất local ledger.
- Bind port conflict với PostgreSQL/eKYC hiện có.

## Tổng kết

Docker là phương tiện repeatable local environment. Đừng lẫn Docker deployment với [Fabric lifecycle](20-Fabric-Lifecycle.md).
