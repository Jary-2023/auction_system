# 实时竞拍大师

面向课程答辩的直播竞拍 MVP，覆盖主播后台、用户端 H5、REST API、WebSocket 实时竞价、Redis 实时态与订单闭环。

## 核心亮点

- 主播/商家后台：创建竞拍、开始/取消、监控当前价与订单结果
- 用户端 H5：直播占位区、实时出价、排行榜、倒计时、被超越提醒、结果页
- 后端核心链路：状态机、幂等键、房间级广播、封顶价成交、自动延时
- 工程可维护性：服务层拆分、路由分离、缓存抽象、基础单测

## 目录结构

- `backend/src/services`: 业务服务与竞拍核心规则
- `backend/src/routes`: REST API
- `backend/src/realtime`: Socket.IO 房间与实时广播
- `frontend/src/components`: 后台和 H5 页面组件
- `frontend/src/lib`: API、Socket、会话封装
- `frontend/src/hooks`: 页面无关逻辑

## 本地运行

### 方式一：直接启动

```bash
cd backend
npm start
```

```bash
cd frontend
npm start
```

前端默认打开 `http://localhost:3000`，后端运行在 `http://localhost:3001`。

### 方式二：Docker Compose

```bash
docker compose up --build
```

## 演示账号

- 后台：用户名 `admin-demo`，身份选择 `主播 / 商家`
- 用户：任意用户名，身份选择 `竞拍用户`

登录采用 Mock 账户，但后端仍签发 JWT，并用于 REST 与 WebSocket 鉴权。

## 竞拍规则

- 支持 `0` 元起拍
- 每次出价必须满足固定加价幅度
- 达到封顶价立即成交
- 结束前命中延时窗口自动延长
- 主播可取消未结束竞拍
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

## WebSocket 事件

- `auction:join`
- `auction:bid`
- `auction:update`
- `auction:ranking`
- `auction:countdown`
- `auction:overbid`
- `auction:extended`
- `auction:result`

## 压测建议

仓库包含 `docs/load-test.js` 示例脚本，可用作出价接口并发压测雏形。建议在答辩材料中展示：

- 单房间 100+ 并发出价
- 延时规则触发
- 幂等键重复提交
- 房间隔离广播

## AI 使用说明

- AI 用于脚手架、样式初稿、测试样例和文档初稿
- 架构拆分、状态机、幂等、并发一致性由人工决策和校验
- 建议答辩时单列“AI 参与边界与人工把控点”

## 已有测试

### 后端

```bash
cd backend
npm test
```

### 前端

```bash
cd frontend
npm test -- --watch=false
```
