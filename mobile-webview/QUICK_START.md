# Quick Start

## 目标

把现有直播竞拍前端封装成一个 Android WebView App，并通过同一 Wi-Fi 访问你电脑上的服务。

## 前置条件

- 你的电脑和手机连接同一无线网
- 电脑上前端入口可从局域网访问
- 当前电脑局域网 IP：`10.198.183.43`

## 推荐访问入口

优先使用：

`http://10.198.183.43:3000`

原因：

- `3000` 是前端统一入口
- `/api` 会被前端代理到后端
- `/socket.io` 也会被前端代理到后端
- WebView 不需要单独改 API 域名

## 打开方式

1. 用 Android Studio 打开：
   - `mobile-webview/android`
2. 找到：
   - `mobile-webview/android/app/build.gradle.kts`
3. 修改默认地址：

```kotlin
buildConfigField("String", "DEFAULT_BASE_URL", "\"http://10.198.183.43:3000\"")
```

4. 连接 Android 手机
5. 点击运行

## App 内使用

- 首页顶部可以输入服务器地址
- 默认会填入 `DEFAULT_BASE_URL`
- 点击“打开”进入竞拍系统
- 点击“重置”恢复默认地址

## 如果打不开

先检查：

1. 电脑上的前端是否真的在监听 `3000`
2. 手机能否在浏览器里打开：
   - `http://10.198.183.43:3000/healthz`
3. Windows 防火墙是否放行了 `3000`

## 当前限制

- 这是局域网开发测试版，不是正式公网发布版
- 电脑关机、换网、休眠后，App 会失联
- 默认允许明文 HTTP，仅适合内网联调
