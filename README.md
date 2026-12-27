# Surge Module

自制与维护的 Surge（iOS / macOS）模块集合。

## 模块列表

### Reddit 去广告
- **模块文件**：`Modules/RedditAdBlock.sgmodule`
- **脚本文件**：`Scripts/reddit-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/RedditAdBlock.sgmodule
  ```
- **核心特性**：
  - 支持 Reddit iOS 2026+ 首页信息流采用的 **GraphQL `@defer` (`multipart/mixed;boundary="graphql"`)** 流式分块响应，精准剔除推广贴（`CellGroup` 含 `adPayload` / `AdMetadataCell` / `isAdPost`），保留正常推荐内容与分页游标。
  - 清除帖子详情与评论区广告（新版 `ConversationAdFeedUnit` 及旧版 `commentsPageAds`）。
  - 兼容标准 GraphQL JSON 响应（子版块、热门、搜索等页面）。
  - 阻止 Reddit 走 HTTP/3（QUIC）以保障 MITM 解密，并拦截 `alb.reddit.com` 广告曝光像素与 `app-ads-services.com` 广告归因 SDK。
  - 可选模块参数：`unblockNsfw`（默认 `false`）、`debug`（默认 `false`）。
