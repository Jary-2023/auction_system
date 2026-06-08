# 商家后台后端接口缺口 TODO

这份文档只记录当前商家后台已经出现 UI 或交互入口，但后端尚未完整实现的接口与业务逻辑。

## 1. 壳层与商家工作台配置

- [ ] `GET /api/merchant/workspace/profile`
  - 用于顶部和侧边栏统一读取商家工作台基础信息。
  - 需要返回：
    - `platformName`
    - `storeName`
    - `storeAvatar`
    - `merchantRoleName`
    - `liveStatus`
    - `unreadNotificationCount`
    - `unreadMessageCount`
    - `currentWorkspaceTitle`

- [ ] `GET /api/merchant/workspace/theme`
  - 当前 TopBar / Sidebar / Layout 的品牌名、状态文案、主题色仍是前端固定值。
  - 需要返回：
    - 平台品牌文案
    - 商家后台副标题
    - 主色 / 强调色
    - 是否启用紧凑布局

- [ ] `PATCH /api/merchant/workspace/theme`
  - 商家自定义后台主题、品牌展示时需要持久化。

## 2. 拍品管理

- [ ] `DELETE /api/items/:itemId`
  - 需要补删除前校验：
    - 是否已被直播场次引用
    - 是否已成交
    - 是否存在进行中的拍卖
  - 需要返回结构化错误码，方便前端提示。

- [ ] `POST /api/items/:itemId/media`
  - 需要支持：
    - 多图上传
    - 图片排序
    - 删除单张图片
    - 返回最新 `imageUrls`

- [ ] `PATCH /api/items/:itemId/media/sort`
  - 当前前端拍品图片顺序无法持久化。

- [ ] `POST /api/items/:itemId/duplicate`
  - 复制拍品基础信息和媒体，不复制历史拍卖记录。
  - 新拍品默认状态应为 `draft`。

## 3. 拍卖规则与上架

- [ ] `GET /api/items/:itemId/auction-rules`
  - 需要返回某个拍品在不同场次下的全部规则记录。
  - 需要标记当前生效规则。

- [ ] `POST /api/items/:itemId/attach-auction`
  - 语义上比直接 `POST /api/auctions` 更清晰。
  - 需要完成：
    - 校验拍品归属
    - 校验场次归属
    - 创建排期
    - 创建规则
    - 返回拍品与规则聚合结果

- [ ] `POST /api/auctions/:auctionId/clone`
  - 用于规则复制、场次复用。
  - 需要支持：
    - 起拍价
    - 加价幅度
    - 封顶价
    - 延时机制
    - 目标场次与顺序

## 4. 直播管理

- [ ] `GET /api/live-stream/rooms/:liveRoomId/dashboard`
  - 当前直播管理页的观众、点赞、分享、评论、出价记录仍是前端自行拼装。
  - 需要聚合返回：
    - 直播状态
    - 当前拍品
    - 在线人数
    - 点赞数
    - 分享数
    - 最近评论
    - 最近出价记录

- [ ] `POST /api/live-stream/rooms/:liveRoomId/comments/reply`
  - 商家后台的快捷回复和客服处理还没有后端接口。

- [ ] `POST /api/live-stream/rooms/:liveRoomId/share`
  - 直播分享统计没有真实累加接口。

## 5. 帮助中心

- [ ] `GET /api/content/help/merchant/categories`
  - 当前只有文章列表，没有分类树接口。

- [ ] `GET /api/content/help/merchant/search?q=`
  - 当前帮助中心搜索只是前端本地过滤。

- [ ] `POST /api/content/help/tickets`
  - 提交工单未实现。
  - 需要字段：
    - 工单分类
    - 问题描述
    - 附件
    - 联系方式
    - 状态流转

- [ ] `GET /api/content/help/tickets`
  - 查询商家自己的工单列表与状态。

## 6. 订单管理

- [ ] `GET /api/orders/:orderId/timeline`
  - 订单详情缺少物流、支付、售后的统一时间线。

- [ ] `POST /api/orders/:orderId/remind-payment`
  - “提醒付款”未实现。
  - 需要限制只有待支付订单可触发，并写入通知记录。

- [ ] `GET /api/orders/:orderId/invoice`
  - 发票详情未实现。

## 7. 用户管理

- [ ] `GET /api/desktop/users/:userId`
  - 当前用户管理页只有列表，没有右侧详情面板所需的聚合详情。
  - 需要包含：
    - 基本资料
    - 标签
    - 地址
    - 最近出价
    - 收藏拍品
    - 商家备注
    - 注册时间
    - 渠道来源
    - 认证状态
    - 累计消费金额
    - 最后活跃时间

- [ ] `PATCH /api/desktop/users/:userId/tags`
  - 用户标签管理未实现。

- [ ] `PATCH /api/desktop/users/:userId/note`
  - 商家备注未实现。

- [ ] `POST /api/desktop/users/:userId/vip`
  - 设为 VIP 未实现。

- [ ] `POST /api/desktop/users/:userId/blacklist`
  - 加入黑名单未实现。

## 8. 数据中心

- [ ] `GET /api/desktop/analytics/detail`
  - 当前只接入了基础统计和部分图表数据。
  - 还缺：
    - 转化漏斗
    - 时段热力
    - 热门拍品 TOP
    - 来源分布细分
    - 趋势洞察

- [ ] `GET /api/desktop/analytics/compare`
  - 环比 / 同比分析未实现。

- [ ] `GET /api/desktop/analytics/date-range`
  - 当前数据中心顶部日期范围和快捷时间按钮仍是前端静态。
  - 如果后续要支持可配置查询范围、默认时间窗、运营口径，需要独立接口或并入 detail 接口。

## 9. 设置中心

- [ ] `GET /api/content/merchant/settings/full`
  - 当前只返回基础设置，不足以支撑完整设置中心。
  - 需要补充：
    - 店铺 logo / 横幅
    - 通知开关
    - 权限成员
    - 安全设置
    - 支付结算配置
    - 主题配置

- [ ] `PATCH /api/content/merchant/settings/notifications`
- [ ] `PATCH /api/content/merchant/settings/security`
- [ ] `PATCH /api/content/merchant/settings/payment`
- [ ] `PATCH /api/content/merchant/settings/theme`
- [ ] `GET /api/content/merchant/settings/members`
- [ ] `POST /api/content/merchant/settings/members`

## 10. 当前前端仍在本地占位的数据区块

这些区域已经有 UI，但还不是后端真实驱动：

- [ ] TopBar 的消息角标数量
- [ ] TopBar 的直播状态文案与颜色
- [ ] Sidebar 的平台品牌名与品牌标识
- [ ] Sidebar 的收起状态持久化
- [ ] 帮助中心快捷入口卡片跳转能力
- [ ] 帮助中心教学视频列表
- [ ] 帮助中心系统公告列表
- [ ] 订单详情中的发票信息
- [ ] 用户详情侧边栏中的备注、地址、最近出价、收藏拍品
- [ ] 数据中心的漏斗、热力、对比分析、趋势洞察
- [ ] 设置中心的通知、安全、支付、主题、成员权限分区

## 建议落地顺序

1. 先补商家工作台 profile / theme 接口，收口壳层动态信息
2. 补拍品媒体与规则接口
3. 补订单详情时间线、提醒付款、发票接口
4. 补用户详情、标签、备注能力
5. 补帮助中心搜索与工单接口
6. 补完整商家设置接口
7. 补数据中心深度分析接口
