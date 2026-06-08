# 实时竞拍大师

> 私有项目仓库，不对外公开，仅用于个人与项目内部使用。

一个面向真实业务场景的实时竞拍系统，包含商家后台、用户端、REST API、WebSocket 实时链路、订单履约以及 Redis 实时态缓存。

## 主要能力

- 商家后台：创建拍卖、开始/取消拍卖、查看订单、维护履约信息
- 用户端：直播间浏览、实时出价、排行榜、倒计时、超越提醒、结果页
- 后端服务：状态机、幂等、房间级广播、自动延时、封顶成交
- 实时基础设施：Redis 实时态、分层缓存、读写分离、压测与健康检查

## 目录结构

- `backend/src/services`：核心业务逻辑与竞拍规则
- `backend/src/routes`：REST API
- `backend/src/realtime`：Socket.IO 房间与实时广播
- `frontend/src/components`：后台端与用户端页面组件
- `frontend/src/lib`：API、Socket、会话封装
- `frontend/src/hooks`：页面无关逻辑
- `scripts`：本地启动、压测和运维脚本

## 环境分层

后端已支持按环境加载配置：

- `.env`
- `.env.development`
- `.env.test`
- `.env.production`
- `.env.local`
- `.env.development.local`
- `.env.test.local`
- `.env.production.local`

示例模板：

- `backend/.env.example`
- `backend/.env.development.example`
- `backend/.env.test.example`
- `backend/.env.production.example`

关键环境变量：

- `NODE_ENV`
- `PORT`
- `DATABASE_DIALECT`
- `DATABASE_URL`
- `DB_SYNC_MODE`
- `REDIS_URL`
- `REDIS_READ_URL`
- `REDIS_WRITE_URL`
- `LOCAL_CACHE_TTL_MS`
- `JWT_SECRET`
- `CORS_ORIGIN`

## 数据库与同步策略

支持两种数据库模式：

- `SQLite`：适合本地快速开发
- `PostgreSQL`：适合长期运行与并发压测

支持的同步策略：

- `safe-sync`：执行 `sequelize.sync()`
- `alter`：执行 `sequelize.sync({ alter: true })`
- `none`：不自动同步，适合生产环境

建议：

- `development`：SQLite + `safe-sync`，或 PostgreSQL + `alter`
- `test`：独立 SQLite / PostgreSQL + `safe-sync`
- `production`：PostgreSQL + `none`

## Redis 分层缓存与读写分离

当前缓存层次：

- `L1`：进程内本地热缓存，默认 TTL `250ms`
- `L2`：Redis 实时态缓存

当前 Redis 拓扑支持：

- `REDIS_READ_URL`：读客户端
- `REDIS_WRITE_URL`：写客户端

如果仅配置：

```bash
REDIS_URL=redis://127.0.0.1:6379
```

系统会自动让读写都走同一个 Redis。

如果要显式分离：

```bash
REDIS_READ_URL=redis://127.0.0.1:6379
REDIS_WRITE_URL=redis://127.0.0.1:6379
LOCAL_CACHE_TTL_MS=250
```

缓存策略：

- 高频读取优先命中本地热缓存
- 出价写入、排行榜写入、锁、幂等统一走写客户端
- 拍卖实时态读取走读客户端

## 本地运行

### 1. 一键启动

推荐直接使用项目根目录下的 PowerShell 脚本：

```powershell
.\start-auction.ps1
```

脚本会自动：

- 停掉占用 `3001` 和 `5173` 的旧进程
- 使用 `test` 环境启动后端
- 使用 Vite 开发模式启动前端
- 自动打开浏览器

如果你只想重启服务、不自动打开浏览器，可以运行：

```powershell
.\restart-local.ps1
```

如果要显式指定后端环境：

```powershell
.\restart-local.ps1 -BackendEnv test
.\restart-local.ps1 -BackendEnv development
.\restart-local.ps1 -BackendEnv production
```

### 2. 手动启动后端

开发环境：

```bash
cd backend
npm run start:dev
```

测试环境：

```bash
cd backend
npm run start:test
```

生产模式：

```bash
cd backend
npm run start:prod
```

### 3. 手动启动前端

```bash
cd frontend
npm run dev
```

默认端口：

- 前端：`http://localhost:5173`
- 后端：`http://localhost:3001`

## Docker 部署

### 后端镜像

```bash
docker build -f backend/Dockerfile -t auction-backend .
```

### 前端镜像

```bash
docker build -f frontend/Dockerfile -t auction-frontend .
```

### 使用 Docker Compose

```bash
docker compose up --build
```

当前 Compose 会启动：

- `backend`
- `frontend`
- `postgres`
- `redis`

特点：

- 不再依赖容器启动时临时执行 `npm install`
- 前端使用多阶段构建，最终由 `nginx` 提供静态文件
- 前后端镜像均基于各自独立 `Dockerfile`
- `backend` 默认以 `NODE_ENV=production` 运行
- `backend` 默认使用 `PostgreSQL + Redis`
- 前后端都带有容器级 `healthcheck`
- 前端通过 Nginx 反向代理 `/api` 和 `/socket.io` 到后端

## PM2 部署

安装依赖后可直接使用：

```bash
cd backend
npx pm2 start ecosystem.config.js --env production
```

常用命令：

```bash
npx pm2 status
npx pm2 logs auction-backend
npx pm2 restart auction-backend
npx pm2 stop auction-backend
```

## 后端运行规范

后端当前已支持：

- `SIGTERM / SIGINT` 优雅停机
- Redis 连接关闭
- Sequelize 连接关闭
- 容器内 JSON 日志输出
- `/api/ready` 就绪探针
- 使用 `pino` 输出结构化 JSON 日志

日志格式示例：

```json
{
  "level": "info",
  "message": "backend started",
  "timestamp": "2026-05-24T00:00:00.000Z",
  "port": 3001,
  "nodeEnv": "production"
}
```

## 数据库迁移

后端已引入正式 migration 机制，替代直接依赖 `sequelize.sync({ alter: true })`。

执行迁移：

```bash
cd backend
npm run migrate
```

当前包含：

- `backend/migrations/001_initial_schema.js`

说明：

- 生产环境建议使用 `DB_SYNC_MODE=none` 并显式执行 migration
- 开发 / 测试环境可通过 migration 初始化表结构

## 健康检查

`GET /api/health` 返回：

- `database.dialect`
- `database.syncMode`
- `cache.mode`
- `cache.localCacheTtlMs`
- `cache.redisReadUrl`
- `cache.redisWriteUrl`
- `cache.readWriteSeparated`
- `metrics.localCacheHits`
- `metrics.localCacheMisses`
- `metrics.redisReads`
- `metrics.redisWrites`
- `metrics.failureByCode`
- 房间在线人数与实时指标

## 标准化压测流程

### 基础压测

```bash
cd backend
npm run load:test
```

需要设置：

- `LOAD_TEST_TOKEN`
- `LOAD_TEST_AUCTION_ID`
- `LOAD_TEST_CONCURRENCY`
- `LOAD_TEST_REQUESTS`
- `LOAD_TEST_START_PRICE`
- `LOAD_TEST_INCREMENT`

### 压测前后指标对比

```bash
cd backend
npm run load:compare
```

或者 Windows PowerShell：

```powershell
.\scripts\run-load-compare.ps1
```

输出会包含：

- 压测结果
- `/api/health` 前后关键指标增量
- 本地缓存命中率
- 平均每次请求 Redis 读次数
- 是否已经出现明显的 L1 缓存收益

## 本地数据库重置

```bash
cd backend
npm run reset:db
```

仅用于本地 SQLite：

- 如果配置了 `DATABASE_URL`，脚本会拒绝执行
- 如果 SQLite 文件被占用，会提示先停后端

## 登录与权限

- `admin`：商家 / 运营角色
- `user`：竞拍用户角色

当前使用轻量账号体系，登录后签发 token，并用于 REST / WebSocket 鉴权。

## 竞拍规则

- 支持 `0` 元起拍
- 每次出价必须满足固定加价幅度
- 达到封顶价立即成交
- 结束前命中延时窗口自动延长
- 商家可取消未结束拍卖
- 无人出价则流拍

## API 概览

### Auth

- `POST /api/auth/login`

### Auctions

- `GET /api/auctions`
- `POST /api/auctions`
- `GET /api/auctions/:id`
- `PATCH /api/auctions/:id`
- `POST /api/auctions/:id/start`
- `POST /api/auctions/:id/cancel`
- `POST /api/auctions/:id/bids`
- `GET /api/auctions/:id/ranking`

### Orders

- `GET /api/orders`
- `GET /api/orders/:id`
- `POST /api/orders/:id/pay`
- `PATCH /api/orders/:id/fulfillment`

## WebSocket 事件

- `auction:join`
- `auction:update`
- `auction:ranking`
- `auction:countdown`
- `auction:overbid`
- `auction:extended`
- `auction:result`

## 测试

后端：

```bash
cd backend
npm test
```

前端：

```bash
cd frontend
npm test -- --watchAll=false
```
