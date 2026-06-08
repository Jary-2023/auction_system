# 高并发场景下的可恢复、可观测与扩展性补强方案

## 1. 文档目标

本文档面向当前直播拍卖系统，聚焦在不推翻现有主链路的前提下，对系统进行三类补强：

- 可恢复：多端状态丢失、连接闪断、缓存失效、基础设施故障后，系统可以自动恢复到正确状态
- 可观测：核心链路具备指标、日志、告警和定位能力，不再依赖人工猜测问题
- 可扩展：在现有 `bidService + realtimeSyncService + cacheService` 的基础上，为后续 Redis 分片和结算 worker 分区预留清晰边界

本文档明确约束如下：

- 不改现有窗口结算模型
- 不推翻现有 `200ms` 出价窗口
- 不重写现有 `bidService` 主流程
- 不把所有价格读取统一切主 Redis
- 先补兜底、恢复、监控、告警约束，再考虑横向扩展

## 2. 当前现状

### 2.1 已有能力

当前系统已经具备以下高并发基础能力：

- 出价入口采用 `200ms` 窗口聚合结算
- 出价请求有 `idempotencyKey`
- 结算阶段有拍品级串行锁
- 实时同步具备 `snapshot + version + delta event`
- Socket.IO 已按 `auction:{auctionId}` 和 `user:{userId}` 进行房间隔离
- `CacheService` 已支持：
  - Redis 读写地址拆分
  - 本地内存兜底
  - 本地 singleflight 重建保护
  - 基础指标采集
- 缓存一致性已具备：
  - 双删
  - 延迟二次删除
  - 失效重试队列
  - DB outbox

### 2.2 现阶段主要短板

当前系统的薄弱点不在“主链路不能跑”，而在“异常情况下缺少稳定兜底”：

- 多端版本丢失后，客户端缺少明确的强制快照恢复闭环
- 监控指标存在零散计数，但缺少统一告警口径和抑制策略
- 缓存一致性能力较强，但缓存击穿、防重建风暴能力不足
- 数据库高可用还停留在单库或弱设计状态，没有明确切换策略
- Redis room 隔离只解决广播范围，不等于 Redis 分片和结算分区

## 3. 总体设计原则

### 3.1 保留主链路，外围补强

本次补强采用“主链路不动、外围增强”的原则：

- 出价判定、窗口结算、成交推进逻辑保持不变
- 新增能力优先通过：
  - 包装 `cacheService`
  - 增强 `realtimeSyncService`
  - 增强健康检查、日志和指标
  - 增加恢复协议和降级策略

### 3.2 区分三类问题

系统当前遇到的高并发问题必须分开治理：

- 正确性问题：版本丢失、出价判定、幂等、资金状态
- 抗压问题：热点 key、缓存击穿、读写风暴
- 运维问题：故障发现、告警噪音、定位效率、恢复动作

如果把三类问题混成“统一切主 Redis”或“统一加缓存”，容易破坏现有可用链路。

## 4. 多端版本丢失后的强制快照恢复

## 4.1 目标

目标不是做到绝对不丢，而是做到：

- 事件丢了能自动发现
- 版本跳跃能自动修复
- 重连后能自动回到最新状态
- 出价后的关键结果能有二次确认

### 4.2 当前问题

当前系统已具备：

- `version`
- `snapshot`
- `reconnect snapshot` 计数
- `outOfOrderDrops` 计数

但仍缺两个闭环：

- 客户端如何在版本跳跃时强制恢复
- 长连接不断但消息异常时如何主动校准

### 4.3 建议方案

#### 1. 客户端版本机

每个拍品在客户端维护：

- `auctionId`
- `lastVersion`
- `lastEventAt`
- `snapshotRecovering`

收到事件时执行固定规则：

- `version === lastVersion + 1`：正常应用
- `version <= lastVersion`：视为重复或乱序，丢弃
- `version > lastVersion + 1`：立即触发强制快照恢复

#### 2. 强制快照恢复入口

服务端增加统一恢复入口，二选一即可：

- Socket.IO 事件：`auction:resync`
- HTTP 接口：`GET /api/auction/:id/snapshot`

返回内容必须包含：

- 当前状态 `status`
- 当前价 `currentPrice`
- 当前领先人 `highestBidderId`
- 排行榜前 N
- `endTime`
- 最新 `version`
- 服务端时间 `serverTime`

客户端恢复时必须采用“全量覆盖”，不能和本地旧状态做局部 merge。

#### 3. 出价后的主动校准

客户端在出价成功拿到 `pending` 后，进入短时等待窗口。

若在约定时间内未收到以下任一事件：

- `bid_settled`
- `window_results`
- `price_changed`

则主动请求一次快照恢复。

#### 4. 重连后的强制恢复

Socket 重连成功后，不信任本地旧状态，必须对当前所在拍品做一次恢复。

原因：

- 连接恢复不代表事件全恢复
- 浏览器后台挂起或网络抖动后，前端本地状态很可能滞后

#### 5. 静默异常校准

客户端若长时间未收到关键事件，但本地仍显示拍卖中，应触发轻量校准：

- 请求当前 `version`
- 或直接恢复完整 snapshot

### 4.4 服务端指标

建议在 `realtimeSyncService` 中补充：

- `snapshot_recover_total`
- `version_gap_total`
- `resync_request_total`
- `resync_success_total`
- `resync_failed_total`
- `silent_recover_total`

### 4.5 风险与约束

- 快照恢复不能无限频触发
- 同一客户端、同一拍品应做恢复节流
- 快照恢复失败要有指数退避
- 重连风暴下要限制单拍品 snapshot 并发

## 5. 可观测性与告警约束

### 5.1 目标

需要把“看到一点运行状态”提升为“故障可发现、可定位、可判责”。

### 5.2 指标体系

建议分四层指标：

#### 1. 请求层

- `http_requests_total`
- `http_request_duration_ms`
- `http_4xx_total`
- `http_5xx_total`

#### 2. 业务层

- `bid_requests_total`
- `bid_success_total`
- `bid_rejected_total`
- `bid_repeated_total`
- `window_settlement_total`
- `window_settlement_duration_ms`
- `window_empty_total`
- `auction_extend_total`

#### 3. 同步层

- `socket_connected_total`
- `socket_reconnect_total`
- `snapshot_sent_total`
- `delta_event_total`
- `out_of_order_drop_total`
- `version_gap_total`
- `snapshot_recover_total`

#### 4. 基础设施层

- `redis_read_duration_ms`
- `redis_write_duration_ms`
- `redis_fallback_total`
- `cache_hit_total`
- `cache_miss_total`
- `cache_stale_hit_total`
- `cache_rebuild_total`
- `cache_rebuild_wait_total`
- `db_query_duration_ms`
- `db_pool_in_use`

### 5.3 日志约束

日志必须具备链路上下文。建议每条关键日志补齐：

- `requestId`
- `traceId`
- `auctionId`
- `liveRoomId`
- `userId`
- `windowId`
- `version`
- `idempotencyKey`

重点记录：

- 出价请求进入
- 出价窗口结算开始/结束
- 快照恢复触发
- 版本跳跃发现
- Redis fallback
- DB 回源触发
- 告警触发与抑制

### 5.4 告警分级

告警分三类：

- P1：资金或成交正确性风险
- P2：核心拍卖链路性能异常
- P3：辅助能力异常或恢复能力下降

建议样例：

- P1
  - 版本回退
  - 出价成功率异常下降
  - 窗口结算失败连续出现
- P2
  - 窗口结算耗时连续高于 `WINDOW_MS`
  - Redis fallback 突增
  - 快照恢复率异常抬高
- P3
  - 列表缓存命中率下降
  - 单房间 reconnect 偏高

### 5.5 告警抑制与约束

必须避免“一直警告”的噪音告警。建议增加以下约束：

#### 1. 时间窗口抑制

同类告警在固定窗口内只触发一次，例如：

- 5 分钟内同一 `auctionId + alertType` 只报一次

#### 2. 连续阈值触发

不要单点触发，要求连续满足条件才告警，例如：

- 连续 3 个周期结算耗时超阈值才触发

#### 3. 恢复通知

告警恢复后要发恢复消息，避免用户只看到异常不看到恢复。

#### 4. 聚合告警

同一问题多拍品同时触发时，应先聚合成系统级告警，再下钻拍品明细。

#### 5. 冷却时间

单条告警在恢复前不重复刷屏，恢复后进入冷却期。

### 5.6 落地方式

第一阶段不强依赖复杂平台，先做：

- `/api/health` 扩充关键统计
- structured logs
- 内存计数器 + Prometheus 风格指标接口
- 告警规则文档化

第二阶段再对接外部监控平台。

## 6. 缓存击穿、防重建风暴与降级

### 6.1 当前能力与缺口

当前系统较强的是：

- 缓存失效一致性
- 删除补偿
- outbox

当前系统较弱的是：

- 热点 key 同时失效后的击穿保护
- Redis 故障时的 DB 回源风暴治理

### 6.2 重点保护对象

优先保护以下 key：

- `auctionDetail`
- `liveRoomDetail`
- `liveRoomList`
- 热门榜单
- 依赖静态详情的 snapshot 读

### 6.3 建议补齐的能力

#### 1. TTL 抖动

防止大量 key 同时过期。

策略：

- 基础 TTL 上叠加 `10% ~ 20%` 随机抖动

#### 2. 空值缓存

防止非法 ID 或不存在资源穿透到 DB。

策略：

- 查不到的结果缓存短 TTL
- 空值结构与正常对象分离

#### 3. singleflight rebuild

同一 key 同时 miss 时，只允许一个请求回源。

策略：

- 进程内 singleflight 保留
- 后续可扩展到 Redis rebuild lock

#### 4. stale-while-revalidate

缓存过期后优先返回短时间旧值，再异步刷新。

适用原因：

- 直播拍卖有 WebSocket 增量同步
- 详情页允许极短时间旧值

#### 5. rebuild 并发上限

Redis 异常时限制同时 DB 回源数，避免把 DB 打穿。

#### 6. fallback 熔断

当 Redis 持续异常且回源过多时：

- 优先返回旧缓存
- 返回简化结果
- 必要时快速失败

### 6.4 指标建议

- `cache_rebuild_total`
- `cache_rebuild_rejected_total`
- `cache_stale_hit_total`
- `cache_null_hit_total`
- `db_fallback_total`
- `db_fallback_rejected_total`

## 7. 数据库 HA 设计和切换策略

### 7.1 设计目标

数据库高可用的目标不是“切换无感”，而是：

- 切换过程中不产生错误成交
- 切换过程中不产生资金错账
- 切换过程中系统可以明确降级

### 7.2 角色划分

建议采用：

- 主库：出价、支付、订单、保证金、状态推进
- 从库：历史列表、报表、后台统计、历史性或弱一致查询
- 代理层：负责读写路由、探活和切主

### 7.3 读写边界

必须读主库：

- 出价判定
- 支付确认
- 订单支付后即时状态查询
- 幂等 token
- 版本/锁/事务状态

可以读从库：

- 历史列表
- 商家报表
- 管理台统计
- 历史性、统计性、非实时决策展示数据

明确约束：

- 直播竞拍中的当前价、领先人、倒计时、实时版本，不走 DB 从库展示链路
- 直播详情页中的实时竞价信息，优先来自 Redis 实时态、窗口结算结果、Socket 快照和增量事件
- 现有价格桶、窗口缓存、快照同步链路继续保留，不因为数据库主从设计被替换
- DB 从库只承担历史、报表、后台聚合和可容忍短延迟的非实时查询

### 7.4 切换策略

建议由数据库代理或编排层完成：

- 故障探测
- 选主
- VIP 或 writer endpoint 切换
- reader endpoint 更新

应用侧只负责：

- 连接池重连
- 短暂失败重试
- 明确降级响应

### 7.5 降级约束

切换窗口内的行为约束：

- 出价、支付允许短时失败，不允许假成功
- 非关键列表优先走缓存
- 后台统计可以短暂延迟
- 管理端展示要标记数据可能滞后

### 7.6 需要补充的运维信息

- 当前主库角色
- 当前从库延迟
- 最近切主时间
- 最近失败原因
- 应用是否进入只读/降级模式

## 8. Redis 分片与结算 worker 分区

### 8.1 先澄清一个误区

当前系统已经有：

- WebSocket 直播间隔离
- 一个直播间对应一个拍品

但这不等于已经完成 Redis 分片。

原因：

- room 只隔离消息订阅者
- Redis key 仍可能全部落到同一个实例
- 结算 worker 仍可能运行在同一处理节点

### 8.2 什么才算真正的分片

真正的分片必须至少满足：

- 不同 `auctionId` 路由到不同 Redis 分片
- 不同 `auctionId` 路由到不同结算 worker
- 同一 `auctionId` 的所有关键 key 固定在同一分区

### 8.3 推荐分片键

统一采用 `auctionId` 作为分片键。

后续 key 结构建议统一为：

- `auction:{id}:state`
- `auction:{id}:ranking`
- `auction:{id}:sync-meta`
- `auction:{id}:window:{windowId}:bids`
- `auction:{id}:idempotency`

这样后续迁移到 Redis Cluster 时，可利用 hash tag 保证同拍品 key 共槽。

### 8.4 结算 worker 分区原则

必须保证：

- 同一 `auctionId` 串行
- 不同 `auctionId` 并行

这意味着后续无论走 MQ 还是内部调度，都要：

- 以 `auctionId` 作为 partition key
- 保证同拍品事件只被一个 worker 处理

### 8.5 当前阶段的边界

现阶段先不改现有结算链路，只做：

- key 命名和路由规划
- 指标预埋
- worker 分区设计文档

待前面的恢复和观测能力补齐后，再进入扩展阶段。

## 9. 落地顺序

### 第一阶段：可恢复

- 补客户端版本机
- 补强制快照恢复入口
- 补重连恢复和出价后主动校准
- 补恢复节流和失败退避

### 第二阶段：可观测

- 扩充 `realtimeSyncService` 计数器
- 扩充 `cacheService` 指标
- 增加 requestId / traceId 日志字段
- 扩充 `/api/health` 与指标输出
- 制定告警抑制规则

### 第三阶段：缓存防击穿

- TTL 抖动
- 空值缓存
- stale-while-revalidate
- rebuild 并发限制
- fallback 熔断

### 第四阶段：数据库 HA 设计落地

- 明确主从角色
- 补应用侧只读降级策略
- 接入数据库代理或高可用编排层

### 第五阶段：Redis 分片与 worker 分区

- 统一 key 规范
- 定义 `auctionId` 路由规则
- 引入分区 worker 或 MQ partition

## 10. 风险与注意事项

- 快照恢复不能失控，否则会形成新的流量峰值
- 告警如果无抑制，会迅速失去价值
- 缓存防击穿必须防止“保护 Redis，打穿 DB”
- 数据库自动切换不能追求业务完全无感，应优先保证正确性
- Redis 分片只解决多拍品扩展，不解决单超级热点拍品的无限并发问题

## 11. 结论

当前系统的出价主链路不需要推翻，窗口结算模型是合理的。现阶段最值得做的不是重写竞价逻辑，而是在现有 `bidService + realtimeSyncService + cacheService` 基础上逐层补强：

- 让状态丢失后可恢复
- 让系统异常时可观测
- 让热点流量下不轻易击穿缓存和数据库
- 让后续 Redis 分片和结算分区有明确演进路径

这样做的收益是：

- 对当前业务破坏最小
- 对答辩、汇报和后续上线最友好
- 能把系统从“能跑”提升到“高并发下可恢复、可观测、可扩展”
## 12. 方案补遗（2026-06-08）

### 12.1 快照恢复入口补充

为闭环“多端版本丢失后的强制快照恢复”，在原有 WebSocket 增量同步之外，补充只读恢复入口：

- `GET /api/auctions/:auctionId/snapshot`

适用场景：

- 客户端发现版本跳变
- WebSocket 重连后本地状态不完整
- 收到乱序事件后主动校准

返回内容建议至少包含：

- 当前拍品核心状态
- 当前价格、领先者、剩余时间
- 最近同步版本号
- 服务端快照时间

### 12.2 数据库切换期间的统一写保护约定

数据库 HA 不仅要解决“如何切主”，还要解决“切主期间如何避免业务假成功”。

正确性敏感写操作在 failover / degraded 窗口内统一拒绝，返回：

- HTTP `503`
- 错误码 `DB_FAILOVER_IN_PROGRESS`

覆盖范围至少包括：

- 出价写入
- 支付确认
- 保证金冻结/解冻
- 幂等 token 占用
- 订单状态推进

### 12.3 数据库切换后的缓存脏数据恢复

数据库切主后，缓存层必须执行固定恢复动作，而不是依赖人工处理：

- 清空本地 L1 cache
- 失效热点拍卖/直播间相关 key
- 记录最近一次恢复标记，便于审计与排障

主要防止：

- 切主后应用继续读取旧本地缓存
- 热点拍品继续使用切换前快照
- 运维无法确认恢复动作是否真正执行

### 12.4 Redis 读写观测补充

方案中应明确区分 Redis 的访问角色，而不是只看总访问量。

建议指标拆分为：

- `redisPrimaryReads`
- `redisReplicaReads`
- `redisWrites`

这样才能判断：

- 强一致读是否真的走了主路径
- 弱一致读是否被错误打到主路径
- 是否存在异常写放大

### 12.5 当前环境边界说明

当前本地环境的真实边界必须写入方案文档，避免把“已设计”误表述为“已完成真实 HA 演练”。

当前环境边界：

- PostgreSQL 为单实例
- Redis 为单实例
- 暂无真实主从复制延迟环境
- 暂无真实自动切主编排层
- 暂无真实 Redis Cluster 分片拓扑

因此本阶段可真实落地并验证的是：

- 应用侧 failover 写保护契约
- 快照恢复链路
- 缓存恢复动作
- 指标、日志、告警抑制
- 降级与可观测能力

以下内容当前只能先完成设计与接口约定，不能宣称已完成真实演练：

- 数据库主从延迟压测
- 自动切主全链路演练
- Redis 分片路由正确性验证
- 真实多 worker 分区结算压测

### 12.6 支付后置动作异步重试与 DLQ 落地边界

本阶段对 MQ / DLQ 的落地遵循“先后置、后核心”的原则：

- 不改订单支付主事务
- 不把支付状态提交放到异步链路
- 只把支付成功后的外围动作接入异步重试

第一批接入范围：

- 支付成功通知
- 支付审计日志

实现要求：

- 以 `orderId` 作为去重键，避免幂等重放导致重复后置任务
- 消费失败按指数退避重试
- 达到最大重试次数后进入 DLQ
- 健康检查和指标中暴露 enqueue / retry / dlq 状态

这样可以先解决：

- 支付后通知或审计偶发失败拖慢主链路
- 同步后置动作失败影响支付接口稳定性
- 失败任务无法追踪、无法重放的问题

### 12.7 SQLite 与 PostgreSQL 测试分层

测试策略不应只保留 SQLite，也不应把所有测试都迁到 PostgreSQL。

建议分层：

- SQLite：默认快速回归
- PostgreSQL：关键资金链路与事务行为验证

优先保留在 SQLite 的测试：

- 纯服务层逻辑
- 接口契约
- 缓存、恢复、告警、DLQ 基础逻辑

必须补 PostgreSQL 的测试：

- 支付幂等
- 订单支付事务
- 保证金流水
- 锁、事务、并发敏感链路

当前已优先落地的 PostgreSQL 场景：

- 保证金充值幂等
- 商家保证金幂等
- 订单支付幂等
- 竞拍保证金冻结 / 释放 / 罚没
- 订单行锁释放后的已提交值可见性
- 同一订单的并发支付竞争
- 同一出价窗口内的并发出价一致性
- 同价并发出价时的先到先得排序

这样做的目的：

- 日常开发仍然能快速回归
- 关键数据库行为不再只靠 SQLite 近似验证
