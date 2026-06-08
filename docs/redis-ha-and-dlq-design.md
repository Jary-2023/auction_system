# Redis 高可用、缓存保护与 DLQ 设计方案

## 1. 文档目标

本文档面向当前直播拍卖系统，补齐以下六项基础设施方案设计：

1. Redis 强一致读策略
2. 热点 key TTL 抖动、空值缓存与 rebuild 限流
3. 出价 / 支付相关 key 强制走主 Redis
4. 标准异步重试与 DLQ 设计，优先接入支付后置动作
5. 多端同步版本丢失检测与强制快照恢复
6. 数据库高可用与自动切换设计说明

本文档重点不是泛泛介绍概念，而是给出适合本项目当前架构的落地方式、风险边界、改造顺序和代码落点建议。

## 2. 当前系统现状

### 2.1 已有能力

- 后端 `CacheService` 已支持 Redis 读写地址拆分、内存降级、本地锁和缓存重建保护。
- 支付链路已通过 `PaymentIdempotencyService` 实现幂等 token 和事务执行包装。
- 缓存一致性已具备“双删 + 失效补偿 + outbox”基础能力。
- 多端同步已具备 `snapshot + version + delta event` 模式。
- Socket 房间模型已区分：
  - 公共拍卖房间 `auction:{auctionId}`
  - 用户定向房间 `user:{userId}`

### 2.2 当前主要风险

- 主写从读场景下可能出现刚写完主 Redis、从 Redis 仍返回旧值。
- Redis 故障时会退化为“本地缓存 + DB”，热点流量可能打穿数据库。
- 缓存失效补偿已有重试，但不是标准消息中间件 DLQ。
- 多端同步尚未补“版本跳跃 -> 强制快照恢复”的完整客户端恢复机制。
- 数据库层未形成正式的主从高可用切换方案，只具备单库事务能力。

## 3. Redis 强一致读策略

### 3.1 为什么要补

Redis 读写分离最容易出的问题不是“Redis 挂了”，而是“Redis 没挂，但从库有复制延迟”。在直播拍卖系统中，以下数据一旦读到旧值，会直接导致业务判断错误：

- 当前价格 `currentPrice`
- 当前最高出价人 `highestBidderId`
- 拍卖同步版本号 `version`
- 倒计时结束时间 `endTime`
- 支付 token 状态
- 幂等 token 状态

因此必须明确区分“展示类读”和“判定类读”。

### 3.2 key 分级策略

#### A. 强一致 key

必须强制读主 Redis，不允许走从库：

- 出价锁 key
- 出价窗口状态 key
- `auction:{id}:sync-meta`
- `paytoken:{token}`
- 出价幂等 token
- 缓存失效补偿处理状态
- 与支付、结算、托管状态相关的短生命周期 key

#### B. 可容忍短暂延迟 key

允许优先读从 Redis：

- 首页直播列表
- 热门直播间列表
- 热门拍卖详情展示缓存
- 榜单、推荐、分类列表
- 商家工作台静态展示区域

#### C. 统计类 key

允许先写 Redis、异步刷库：

- 在线人数
- 点赞数
- 评论计数
- 商家看板聚合统计

### 3.3 强一致读实现方式

当前 `CacheService` 已支持 `preferPrimary`，后续应统一在以下场景中显式开启：

- 出价请求进入前读取当前拍卖实时态
- 出价成功后立即查询当前价
- 支付 token 消费前后读状态
- 结算动作后查询支付 / 托管状态
- 生成和消费实时版本号时

建议实现规则：

- 默认读：读从 Redis
- 强一致读：`preferPrimary: true`
- 若发现副本延迟超过阈值，关键读统一回退主 Redis

### 3.4 补强项

- 在健康检查中增加 replica lag 指标
- 在日志中记录“关键读是否回退到主库”
- 对于关键写可考虑使用 `WAIT` 降低主挂后副本未同步的窗口

## 4. 热点 key 保护方案

### 4.1 哪些 key 最容易形成读风暴

- `liveRoomDetail`
- `auctionDetail`
- 首页直播列表
- 热门直播列表
- 榜单类 key
- 商家工作台聚合 key

### 4.2 哪些 key 最容易形成写风暴

- `auction:{id}:sync-meta`
- 出价锁 key
- 在线人数
- 点赞计数
- 缓存失效事件队列

### 4.3 需要补的三项机制

#### 1. TTL 抖动

问题：
大量热点 key 同时过期会触发雪崩。

方案：
为缓存 TTL 增加随机抖动，例如 `baseTtl * (0.9 ~ 1.1)`。

适用：

- 首页直播列表
- 热门榜单
- 热门拍卖详情
- 商家聚合看板

#### 2. 空值缓存

问题：
不存在的 key 或非法 id 会持续穿透缓存打 DB。

方案：

- 对“查不到”的结果缓存短 TTL，例如 30~60 秒
- 空值也要区分结构化 null，不允许与正常对象混淆

适用：

- 非法拍卖 id
- 非法直播间 id
- 用户反复请求不存在资源

#### 3. rebuild 限流

问题：
Redis 故障或热点失效后，多个实例仍可能同时回源数据库。

方案：

- 保留当前单 key inflight singleflight
- 增加全局 rebuild 并发上限
- 增加单 key rebuild 频控
- 超限时允许：
  - 返回旧缓存
  - 返回降级结果
  - 直接短路失败，避免拖垮 DB

## 5. Redis 故障降级策略

### 5.1 当前能力

当前系统在 Redis 不可用时会退化为：

- 本地内存缓存
- 本地进程锁
- 真源回退数据库

这是“降级可用”，但不是“多实例强一致”。

### 5.2 风险边界

Redis 故障时：

- 单实例场景仍可运行
- 多实例场景下，实例之间无法共享分布式锁
- 这会导致热点 key 同时回源、并发写保护减弱

### 5.3 建议

- 明确 Redis 故障时系统进入“降级模式”
- 降级模式下对高频写接口增加限流
- 对热门页面优先返回旧缓存或简化数据
- 在 `/api/health` 暴露当前 `cacheMode`

## 6. 出价 / 支付相关 key 强制走主 Redis

### 6.1 需要强制主读的链路

#### 出价链路

- 读取当前拍卖实时态
- 判断最高价与最高出价人
- 判断是否命中延时竞拍
- bump 版本号
- 定向广播被超越

#### 支付链路

- 读取支付 token
- 消费支付 token
- 校验 token 状态
- 查询支付后的托管 / 结算相关短生命周期状态

### 6.2 为什么不能走副本

副本延迟会导致：

- 用户明明已领先，但读取到旧 `highestBidderId`
- 用户明明已支付，但读取到旧 token 状态
- 版本号被旧值覆盖，导致多端同步错乱

### 6.3 代码改造建议

建议在以下服务中统一补 `preferPrimary`：

- `cacheService.getJson(...)`
- `cacheService.getHash(...)`
- `realtimeSyncService.getSyncMeta(...)`
- `paymentIdempotencyService.consumeToken(...)`
- 出价前读取实时态的所有位置

## 7. 标准异步重试与 DLQ 设计

### 7.1 当前状态

当前已实现的是：

- DB outbox：`CacheInvalidationEvent`
- Redis / 本地列表重试：缓存失效补偿队列

这足够处理缓存失效，但不适合扩展为支付后置动作总线。

### 7.2 为什么要接 MQ

支付成功后，如果把所有后置动作继续同步串在主请求中，会带来三个问题：

- 延迟被拉长
- 下游偶发失败会影响主支付成功返回
- 没有标准死信重试和人工补偿入口

因此建议把以下动作从同步链路拆出来：

- 支付成功通知
- 结算单生成
- 风控事件记录
- 对账任务
- 异步消息推送
- 数据分析事件沉淀

### 7.3 MQ 选型建议

当前项目更适合优先接入 RabbitMQ，而不是 Kafka。

原因：

- 需要的是可靠任务投递，不是海量日志流
- 需要延迟重试、死信队列、人工重放
- 接入和维护成本更低

### 7.4 队列设计建议

#### 主队列

- `payment.post_actions`

#### 死信队列

- `payment.post_actions.dlq`

#### 事件结构

- `eventId`
- `eventType`
- `businessKey`
- `orderId`
- `paymentOrderId`
- `occurredAt`
- `payload`
- `retryCount`

### 7.5 重试策略

- 可重试错误：
  - 网络超时
  - 下游服务不可达
  - 短暂资源竞争
- 不可重试错误：
  - 业务参数错误
  - 状态机非法转换
  - 幂等冲突

退避建议：

1. 第 1 次失败：1s
2. 第 2 次失败：5s
3. 第 3 次失败：30s
4. 第 4 次失败：5m
5. 超过阈值进入 DLQ

### 7.6 处理原则

- 主交易事务成功后，只发事件，不再同步做所有后置动作
- 消费端必须幂等
- DLQ 必须支持人工重放
- 后台必须有失败事件查询能力

## 8. 多端同步版本丢失检测与强制快照恢复

### 8.1 当前能力

当前系统已经具备：

- `snapshot`
- `version`
- 增量事件广播
- reconnect snapshot
- `auction:{id}` 广播房间
- `user:{id}` 定向房间

### 8.2 当前缺口

当前还应补“客户端版本跳跃检测”。

问题场景：

- 客户端当前 `lastVersion = 12`
- 下一个事件直接收到 `version = 15`
- 说明 13、14 已丢失

若继续直接应用事件，客户端状态会错误。

### 8.3 标准处理

客户端收到事件时按以下规则处理：

- `event.version === lastVersion + 1`
  - 正常应用
- `event.version <= lastVersion`
  - 丢弃旧事件
- `event.version > lastVersion + 1`
  - 标记版本断层
  - 立即请求新的 `snapshot`
  - 用快照覆盖本地状态

### 8.4 建议补强

- snapshot 返回时带完整版本号
- 客户端统一封装 version guard
- reconnect 请求显式带 `lastVersion`
- 服务端记录 gap 恢复次数

## 9. 数据库高可用与自动切换方案说明

### 9.1 什么叫数据库自动切换

数据库自动切换不是“数据库挂了手工改配置”，而是：

- 主库故障被自动探测
- 某个副本被自动提升为新主库
- 应用连接自动指向新主库
- 读写流量重新路由
- 业务中断窗口可控

### 9.2 当前系统现状

当前代码中未看到数据库主从自动切换的正式落地实现，仍应视为单库事务模型。

### 9.3 如果未来选 PostgreSQL

建议方案：

- `Patroni + etcd + HAProxy/PgBouncer`

职责：

- Patroni：主从状态管理与 failover
- etcd：存储一致性元数据
- HAProxy / PgBouncer：统一接入层

### 9.4 如果未来选 MySQL

建议方案：

- `MySQL MGR + ProxySQL`
或
- `Orchestrator + ProxySQL`

### 9.5 需要写进答辩 / 设计文档的指标

- RPO：可接受数据丢失窗口
- RTO：可接受恢复时间
- 主库探测周期
- 副本提升策略
- 应用重连机制
- 脑裂保护策略

## 10. 改造优先级建议

### P0：立即补

1. Redis 强一致读策略
2. 出价 / 支付相关 key 强制走主 Redis
3. 热点 key TTL 抖动 + 空值缓存 + rebuild 限流

### P1：第二阶段补

4. 支付后置动作接入 MQ
5. 标准重试 + DLQ
6. 多端版本 gap 检测与强制 snapshot 恢复

### P2：方案先行

7. 数据库高可用与自动切换正式方案
8. 主从延迟监控与自动主读回退策略

## 11. 建议代码落点

### Redis 一致性与热点缓存

- `backend/src/services/cacheService.js`
- `backend/src/services/realtimeSyncService.js`
- `backend/src/services/paymentIdempotencyService.js`
- `backend/src/services/bidService.js`

### MQ / DLQ

- 新增 `backend/src/services/messageBusService.js`
- 新增 `backend/src/services/paymentPostActionPublisher.js`
- 新增 `backend/src/services/paymentPostActionConsumer.js`
- 新增 `backend/src/models/outboxEvent.js` 或复用现有 outbox 模式

### 多端同步恢复

- `backend/src/realtime/index.js`
- `frontend/src/lib/socket.ts`
- `frontend/src/pages/user/LiveAuctionPage.tsx`
- 后续复用到用户端其他实时页面

### 数据库高可用

- 当前先落文档
- 后续由部署层、配置层和连接池层共同补齐

## 12. 最终结论

本项目当前已经具备基础的缓存降级、事务回滚、审计记录、缓存失效补偿和多端实时同步能力，但仍需从“可运行”补到“可容灾、可高并发、可恢复”。最应该优先补的是 Redis 一致性边界和热点保护，其次是支付后置动作的 MQ 化与 DLQ 化，最后再完善多端版本恢复和数据库高可用切换方案。这样才能把直播拍卖系统从功能完整推进到工程可靠。
