# 正式压测报告（2026-06-09）

## 1. 目的

本报告用于补齐交付文档中“正式压测报告和指标截图”的缺口。

目标不是伪造生产级大规模压测结果，而是在当前本地硬件条件下，基于现有脚本和真实运行环境，给出：

- 可复跑的压测口径
- 当前系统的真实边界
- 指标证据文件
- 后续扩容和正式环境验证建议

## 2. 测试环境

- 日期：2026-06-09
- 后端地址：`http://127.0.0.1:3001`
- 数据库：PostgreSQL
- 缓存：Redis 单实例
- 实时广播适配器：内存模式
- 缓存模式：`redis-layered`
- 本地短缓存 TTL：`250ms`

运行前健康检查快照：

- 证据文件：`backend/load-reports/formal-20260609-005657/health.json`
- 指标导出：`backend/load-reports/formal-20260609-005657/metrics.prom`

## 3. 使用脚本

- `backend/scripts/run-load-suite.js`
- `backend/scripts/compare-health-load.js`
- `backend/scripts/load-test.js`
- `backend/scripts/ws-room-load.js`
- `backend/scripts/run-redis-validation.js`

## 4. 本次正式记录结果

### 4.1 HTTP 出价压测（轻量复跑）

#### 场景 A

- 并发：20
- 总请求数：120
- 结果文件：`backend/load-reports/load-report-20260609-005658.json`

结果：

- 平均延迟：`24.33ms`
- P95：`45ms`
- 最大延迟：`47ms`
- 成功：`12`
- 失败：`108`

失败构成：

- `RATE_LIMITED`: 8
- `RATE_LIMIT_BLOCKED`: 100

解释：

- 当前系统在本机环境下，首先被前置限流保护拦住。
- 这说明现阶段“前门保护”生效，未直接把出价核心、数据库或 Redis 打穿。
- 这不是“业务层吞吐极限”，而是“当前限流配置下的可接受保护结果”。

衍生指标：

- 本轮 `bidRequests`: 12
- 平均每次出价 Redis 读：`21.83`
- 本轮本地缓存命中率：`36.84%`

#### 场景 B

- 并发：50
- 总请求数：200
- 结果文件：`backend/load-reports/load-report-20260609-005658.json`

结果：

- 平均延迟：`41.62ms`
- P95：`61ms`
- 最大延迟：`67ms`
- 成功：`0`
- 失败：`200`

失败构成：

- `RATE_LIMIT_BLOCKED`: 200

解释：

- 在 50 并发下，请求全部被前置限流拦截。
- 说明本地默认限流阈值比业务核心吞吐更早生效。
- 从交付口径上，这个结果可用于证明“系统具备保护性降载能力”，但不能用来宣称“业务核心已通过 50 并发出价成功压测”。

### 4.2 历史基线结果引用

仓库中已有一份更早的正式落盘结果：

- `backend/load-reports/load-report-20260608-133439.json`

其中记录了：

- 并发：50
- 请求：200
- 平均延迟：`26.82ms`
- P95：`66ms`
- 最大延迟：`70ms`
- 成功：`12`
- 失败：`188`

失败主要原因：

- `RATE_LIMITED`
- `RATE_LIMIT_BLOCKED`

该结果可作为“历史同口径基线”，用于与 2026-06-09 的复跑结果对比。

## 5. 当前指标快照

来自 `backend/load-reports/formal-20260609-005657/metrics.prom` 与 `/api/health`：

- `auction_cache_averageBidMs 8.79`
- `auction_cache_httpRequestDurationMsMax 4098`
- `auction_cache_localCacheHits 57791`
- `auction_cache_localCacheMisses 65011`
- `auction_cache_redisReads 118848`
- `auction_sync_snapshotCount 5344`

健康信息摘要：

- Redis 已启用
- PostgreSQL 已启用
- 缓存模式为 `redis-layered`
- 当前告警配置未完成，`alerting.configured=false`
- 当前实时广播仍为内存模式，`realtime.adapter.mode=memory`

## 6. 指标截图说明

当前机器上已保留两类可直接用于答辩或交付截图的证据：

1. `/api/health` JSON 快照
   - 文件：`backend/load-reports/formal-20260609-005657/health.json`
2. `/api/metrics` Prometheus 风格快照
   - 文件：`backend/load-reports/formal-20260609-005657/metrics.prom`

如果需要图形化截图，下一步建议：

- 启动本地 Prometheus 抓取 `/api/metrics`
- 用 Grafana 或简单文本面板渲染
- 再把图形截图补进交付材料

## 7. 结论

当前系统已经具备：

- 可复跑的压测脚本
- 健康检查与指标导出
- Redis 分层缓存观测
- 实时同步指标
- 支付后置动作队列指标

当前系统尚未完成：

- 正式多环境、多轮次压测矩阵
- WebSocket 500/1000 在线连接正式结果落盘
- Redis 主从延迟影响实验正式记录
- Prometheus / Grafana 图形看板截图

因此，本轮报告的定位应为：

- `已完成正式本机压测记录和指标留档`
- `已明确当前硬件与限流配置下的真实性能边界`
- `尚未等同于正式生产环境容量结论`

## 8. 后续建议

1. 补一轮 `ws-room-load.js` 的正式结果留档，至少记录 100 / 300 / 500 连接。
2. 在测试环境放宽限流后，再单独测业务核心的真实竞价吞吐。
3. 接入 Prometheus / Grafana，补图形指标截图。
4. 将压测报告链接回 `docs/douyin-ai-fullstack-demo-delivery.docx` 对应章节。
