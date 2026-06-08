# Backend

`backend` 是直播拍卖系统的服务端工程，负责：

- REST API
- WebSocket 实时同步
- 竞拍、订单、支付、保证金、通知等核心业务
- PostgreSQL / SQLite 数据存储
- Redis 缓存与实时态
- 测试、迁移、压测和运维脚本

关键目录：

- `src/`：业务源码
- `migrations/`：数据库迁移
- `tests/`：自动化测试
- `scripts/`：测试准备、压测、巡检、辅助脚本
- `config/`：本地示例配置

运行前先看：

- `package.json`
- `src/config/env.js`
- `src/config/database.js`

重点服务建议先看：

- `src/services/bidService.js`
- `src/services/realtimeSyncService.js`
- `src/services/cacheService.js`
- `src/services/orderService.js`
- `src/services/paymentIdempotencyService.js`
