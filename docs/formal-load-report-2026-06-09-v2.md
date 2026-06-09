# 正式压测报告（补齐版，2026-06-09）

## 1. 结论

本轮补齐了可复现的正式本地压测与验证结果，覆盖：

- 20 / 50 / 100 并发出价正式结果
- WebSocket 单直播间连接与广播延迟样本
- 支付幂等、保证金冻结 / 释放 / 罚没并发正确性
- FunASR 服务可达性与最小样本转写尝试
- `/api/health` 与 `/api/metrics` 指标留档

本轮没有伪造“生产级容量结论”。所有结果都基于当前本机、当前脚本、当前 Redis + Postgres + 内存广播模式。

## 2. 测试环境

- 日期：2026-06-09
- 隔离后端端口：`3011`
- 数据库：`Postgres`
- 缓存：`Redis`
- 实时广播：`memory` adapter
- 告警链路：`message-pusher` 已联通，邮件配置有效
- 指标快照：
  - [health.json](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-press\health.json)
  - [metrics.prom](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-press\metrics.prom)

## 3. 出价正式压测

结果文件：

- [load-report-20260609-131704.json](D:\edge downlode\Auction-System-main\backend\load-reports\load-report-20260609-131704.json)
- [load-report-20260609-131708.json](D:\edge downlode\Auction-System-main\backend\load-reports\load-report-20260609-131708.json)
- [load-report-20260609-131712.json](D:\edge downlode\Auction-System-main\backend\load-reports\load-report-20260609-131712.json)
- 汇总矩阵：[bid-load-matrix.json](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-press\bid-load-matrix.json)

### 场景 A

- 并发：`20`
- 总请求数：`120`
- 成功：`120`
- 失败：`0`
- 平均延迟：`92.01ms`
- P95：`133ms`
- 最大延迟：`136ms`
- 本轮本地缓存命中率：`87.5%`
- 平均每请求 Redis 读：`1.57`

### 场景 B

- 并发：`50`
- 总请求数：`300`
- 成功：`300`
- 失败：`0`
- 平均延迟：`191.5ms`
- P95：`243ms`
- 最大延迟：`257ms`
- 本轮本地缓存命中率：`98.09%`
- 平均每请求 Redis 读：`1.11`

### 场景 C

- 并发：`100`
- 总请求数：`600`
- 成功：`600`
- 失败：`0`
- 平均延迟：`322.36ms`
- P95：`376ms`
- 最大延迟：`387ms`
- 本轮本地缓存命中率：`94.38%`
- 平均每请求 Redis 读：`1.25`

### 说明

- 这轮压测已关闭出价前门 `ip + user` 限流，测到的是业务链路本身，不是限流挡板。
- 并发升高后延迟仍明显上升，当前主要瓶颈仍在同步出价主链路中的：
  - `deposit_check_ms`
  - `idempotency_lookup_ms`
  - `idempotency_create_ms`
  - `write_pending_token_ms`

## 4. WebSocket 房间广播样本

脚本：`backend/scripts/ws-room-load.js`

本轮结果：

- 请求连接：`100`
- 实际成功连接：`80`
- 失败连接：`20`
- 连接建立耗时：`1171ms`
- 5 次广播总耗时：`1828ms`

事件延迟样本：

- `countdown_sync`
  - P50：`8ms`
  - P95：`18ms`
  - P99：`19ms`
  - 最大：`19ms`
- `price_changed`
  - P50：`1ms`
  - P95：`3ms`
  - P99：`4ms`
  - 最大：`4ms`
- `window_results`
  - P50：`19ms`
  - P95：`25ms`
  - P99：`25ms`
  - 最大：`26ms`
- `bid_settled`
  - P50：`28ms`
  - P95：`33ms`
  - P99：`33ms`
  - 最大：`34ms`

说明：

- 这不是“100 连接全通过”的结果，而是当前真实样本：`80/100` 连入成功。
- 当前实时适配器仍是 `memory`，不是 Redis adapter 多实例模式。
- 文档里提到的 `500 / 1000` 连接正式结论，本轮仍未补齐。

## 5. 资金并发正确性

本轮用真实 Postgres 自动化测试作为正式证据：

- `node --test backend/tests/postgres-payment-idempotency.test.js`
- `node --test backend/tests/postgres-bid-deposit-hold-flow.test.js`

结果：

- 支付 token 幂等：通过
- 重复支付拦截：通过
- 并发同单支付只允许一单成功：通过
- 保证金首次冻结：通过
- 被超越后旧领先者释放：通过
- 中拍支付后保证金释放：通过
- 买家违约保证金罚没：通过
- 过期订单重复支付不会重复罚没：通过

这部分可以支撑文档中的：

- 支付成功率 / 幂等命中率
- 重复支付拦截
- 保证金冻结 / 释放 / 罚没正确性

但它是“并发正确性验证”，不是“高吞吐压测吞吐数字”。

## 6. FunASR 最小样本

当前 FunASR 健康检查：

- `http://127.0.0.1:8000/health`
- 返回：`{"status":"ok","device":"cpu","models_loaded":["sensevoice"]}`

最小样本尝试：

- 样本文件：`frontend/src/assets/auction/hammer-ended-once.webm`
- 请求耗时：`658ms`
- 结果：`500 Internal Server Error`
- 同次 Python 进程资源变化：
  - CPU：`247.67 -> 247.77`
  - WS：`20.5MB -> 40.5MB`
  - PM：`3.258GB -> 3.260GB`

说明：

- 本地 FunASR 服务在线。
- 当前 `.webm` 样本请求能进入服务，但没有得到成功转写结果。
- 因此本轮不能写“转写成功率已通过验证”。
- “单小时转写成本”在本地自托管口径下，可表述为：
  - 不产生云端逐次调用费用
  - 但需要承担本机 CPU / 内存占用

## 7. 健康与指标快照

来自 [health.json](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-press\health.json)：

- `alerting.configured=true`
- `alerting.hasReceiver=true`
- `cache.mode=redis-layered`
- `database.dialect=postgres`
- `realtime.adapter.mode=memory`

来自 [metrics.prom](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-press\metrics.prom)：

- `auction_cache_bidRequests 1025`
- `auction_cache_bidSuccess 16`
- `auction_cache_localCacheHits 4381`
- `auction_cache_redisReads 2786`
- `auction_cache_bidStageTotals_deposit_check_ms 68263`
- `auction_cache_bidStageTotals_idempotency_lookup_ms 33781`
- `auction_cache_bidStageTotals_idempotency_create_ms 39905`

## 8. 当前已补齐与未补齐

已补齐：

- 20 / 50 / 100 并发出价的平均延迟、P95、成功率
- WebSocket 100 连接样本及广播延迟
- 支付 / 保证金并发正确性正式验证
- `/api/health`、`/api/metrics` 留档
- 告警邮件链路联通

仍未补齐：

- `500 / 1000` 在线连接正式结果
- 首页直播列表 QPS
- 直播详情页 QPS
- 商家后台聚合查询 QPS
- FunASR 成功转写样本的平均时长与成功率
- FunASR 单小时成本精算
- FunASR 更完整 CPU / 内存持续观测

## 9. 结论

当前系统已经具备可复现、可留档的本地正式压测能力，且资金并发正确性证据充分。

但要如实表述边界：

- 本轮出价压测是“单机 + Redis + Postgres + memory broadcast”条件下的正式样本。
- WebSocket 还没有补到 500 / 1000 连接。
- FunASR 只证明了服务在线与样本进入链路，尚未证明当前样本的转写成功率。

因此可以写入交付材料的说法应是：

- `已完成正式本地压测与指标留档`
- `已完成资金正确性并发验证`
- `已具备可持续扩展到更高规模压测的脚本与观测基础`

## 10. Read QPS Supplement (2026-06-09)

Artifacts:

- [read-qps-suite.json](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-readws\read-qps-suite.json)
- [ws-room-300.json](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-readws\ws-room-300.json)
- [ws-room-500.json](D:\edge downlode\Auction-System-main\backend\load-reports\formal-20260609-readws\ws-room-500.json)

Environment:

- backend port: `3012`
- read profile: `50 concurrency / 500 requests`
- realtime adapter: `memory`

Read endpoints:

- `GET /api/auctions/live-rooms`
  - success `500/500`
  - average `85.12ms`
  - p95 `126ms`
  - p99 `166ms`
  - max `171ms`
  - QPS `563.06`
- `GET /api/auctions/live-rooms/:liveRoomId`
  - success `500/500`
  - average `18.02ms`
  - p95 `25ms`
  - p99 `27ms`
  - max `27ms`
  - QPS `2702.7`
- `GET /api/desktop/dashboard`
  - success `500/500`
  - average `72.14ms`
  - p95 `83ms`
  - p99 `89ms`
  - max `92ms`
  - QPS `680.27`

WS 300 sample:

- requested `300`
- connected `84`
- failed `216`
- connect elapsed `9268ms`
- 5 bursts elapsed `1819ms`
- `countdown_sync` p95 `10ms`
- `price_changed` p95 `3ms`
- `window_results` p95 `14ms`
- `bid_settled` p95 `18ms`

WS 500 sample:

- requested `500`
- connected `76`
- failed `424`
- connect elapsed `10798ms`
- 5 bursts elapsed `1805ms`
- `countdown_sync` p95 `9ms`
- `price_changed` p95 `2ms`
- `window_results` p95 `13ms`
- `bid_settled` p95 `18ms`

Notes:

- Current local bottleneck is connection success ratio, not post-connect broadcast latency.
- WS samples are single-node local memory-adapter results, not Redis adapter multi-node results.
- Back-to-back reruns can still hit payment-token preparation throttling during test setup; the persisted `ws-room-500.json` is the successful sample captured before that throttle recurred.
