# Services

本目录是后端核心业务层，也是整个系统最重要的目录。

重点服务：

- `bidService.js`：出价与窗口结算
- `realtimeSyncService.js`：快照、版本号、恢复
- `cacheService.js`：缓存与高并发保护
- `orderService.js`：订单支付
- `paymentIdempotencyService.js`：支付幂等
- `accountService.js`：保证金与账户动作
- `auctionAssistantService.js`：智能助手

设计原则：

- 核心规则放 service，不放 route
- 复杂链路优先在这里做事务、一致性和恢复控制
