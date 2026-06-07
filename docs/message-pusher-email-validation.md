# Message Pusher 邮件告警联通验证说明

## 1. 目标

本文档用于说明本地 `message-pusher-master` 的启动、邮箱通道配置以及告警邮件联通验证方式。

当前接收地址固定为：

- `3630729140@qq.com`

## 2. 当前已完成状态

当前仓库内已经完成以下准备工作：

- `message-pusher-master/web` 已可本地构建
- Go 运行环境已验证可用
- `message-pusher` 可在本地 `3010` 端口启动
- root 账号可登录
- root 用户已可生成 push token
- root 用户已建立 `email` 通道
- root 用户本地测试邮箱已写入 `3630729140@qq.com`
- 拍卖系统后端已预留 `message-pusher` 告警对接配置

## 3. 启动脚本

本地启动 `message-pusher`：

```powershell
.\scripts\start-message-pusher-local.ps1
```

该脚本会自动完成：

- 检查 `web/build`
- 必要时执行 `npm install`
- 必要时执行 `npm run build`
- 使用 Go 启动本地服务
- 校验 `http://127.0.0.1:3010/api/status`

## 4. 邮件配置与验证脚本

配置 SMTP 并执行一次真实邮件发送验证：

```powershell
.\scripts\configure-message-pusher-email.ps1 `
  -SmtpServer "smtp.qq.com" `
  -SmtpPort 465 `
  -SmtpAccount "<发件邮箱>" `
  -SmtpToken "<SMTP授权码>"
```

脚本会自动完成：

- 登录本地 `message-pusher`
- 写入 SMTP 配置
- 确保 root 用户绑定 `3630729140@qq.com`
- 确保 root 用户存在默认 `email` 通道
- 调用 `/push/root` 发送一封测试告警邮件

## 5. 当前验证结果

在未配置 SMTP 的情况下，当前真实推送结果为：

```json
{"message":"dial tcp :587: connectex: No connection could be made because the target machine actively refused it.","success":false}
```

这说明当前链路已经验证到：

- `message-pusher` 服务正常
- 登录正常
- push token 正常
- `email` 通道正常
- 接收邮箱已配置

当前唯一剩余阻塞点是：

- SMTP 服务地址、端口、发件账号和授权码尚未配置

## 6. 后端告警对接配置

拍卖系统后端已预留如下配置项：

- `ALERT_MESSAGE_PUSHER_BASE_URL`
- `ALERT_MESSAGE_PUSHER_USER`
- `ALERT_MESSAGE_PUSHER_TOKEN`
- `ALERT_MESSAGE_PUSHER_CHANNEL`
- `ALERT_EMAIL_RECEIVER`

建议在本地联通验证完成后，填写为：

- `ALERT_MESSAGE_PUSHER_BASE_URL=http://127.0.0.1:3010`
- `ALERT_MESSAGE_PUSHER_USER=root`
- `ALERT_MESSAGE_PUSHER_TOKEN=<root token>`
- `ALERT_MESSAGE_PUSHER_CHANNEL=email`
- `ALERT_EMAIL_RECEIVER=3630729140@qq.com`

## 7. 完成判定

只有满足以下条件，才可认为邮件联通验证完成：

- `configure-message-pusher-email.ps1` 返回 `success: true`
- `3630729140@qq.com` 实际收到测试邮件
- 后端通过 `AlertService` 调用 `message-pusher` 成功返回
