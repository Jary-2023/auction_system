# API 与实时事件说明

## 登录

### `POST /api/auth/login`

请求体：

```json
{
  "username": "admin-demo",
  "role": "admin"
}
```

响应：

```json
{
  "token": "jwt-token",
  "user": {
    "id": 1,
    "username": "admin-demo",
    "role": "admin"
  }
}
```

## 创建竞拍

### `POST /api/auctions`

请求头：

```text
Authorization: Bearer <token>
```

请求体：

```json
{
  "title": "稀世珠宝竞拍",
  "item": {
    "name": "蓝宝石项链",
    "imageUrl": "https://example.com/item.jpg",
    "description": "馆藏级珠宝"
  },
  "startingPrice": 0,
  "incrementAmount": 100,
  "ceilingPrice": 5000,
  "startTime": "2026-05-24T10:00:00.000Z",
  "endTime": "2026-05-24T10:10:00.000Z",
  "extensionSeconds": 15,
  "extensionTriggerSeconds": 20,
  "status": "SCHEDULED"
}
```

## 出价

### `POST /api/auctions/:id/bids`

```json
{
  "bidPrice": 1500,
  "idempotencyKey": "1-1748089000000"
}
```

## 排行榜

### `GET /api/auctions/:id/ranking`

响应字段：

- `userId`
- `username`
- `displayName`
- `bidPrice`
- `rank`

## WebSocket

鉴权：连接时通过 `auth.token` 传入 JWT。

### 客户端发送

- `auction:join`
- `auction:bid`

### 服务端推送

- `auction:update`
- `auction:ranking`
- `auction:countdown`
- `auction:overbid`
- `auction:extended`
- `auction:result`
- `auction:error`
