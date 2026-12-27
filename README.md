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

### 滴滴出行去广告
- **模块文件**：`Modules/DiDiAdBlock.sgmodule`
- **脚本文件**：`Scripts/didi-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/DiDiAdBlock.sgmodule
  ```
- **核心特性**：
  - 精准移除滴滴出行首页下方推广板块：**靠谱租车**（`homedown_car_rental`）、**热门活动推荐**（`homedown_banner`）、**省心包车**（`homedown_chartered_car`）、**滴滴机票**（`homedown_airticket`）、**滴滴酒店**（`homedown_hotel`），保留核心打车/定位/预约/扫码功能。
  - 通过 `[Map Local]` 拦截 `res.xiaojukeji.com/resapi/activity/mget`（首页下方轮播横幅 `mult_home_banner` 如「上滴滴订门票」、开屏 `pas_start_page`、弹窗公告与二楼推广），并清除首页运营广告横幅（`communicate_card`）及广告追踪（`adtrack.xiaojukeji.com`）。
  - 阻断滴滴 TCP `25641` 自研长连接、QUIC 与 HTTPDNS（`hd.xiaojukeji.com`），并通过 `IP-ASN,63646` 及网关段 `no-resolve` 规则仅拦截绕过 DNS 的无 SNI 裸 IP 直连（不影响任何正常域名请求），迫使滴滴 `OKNet` 稳定回退至标准域名 + SNI，实现纯域名 MITM（零误伤同 IP 的 `api.didi.cn`、`security.xiaojukeji.com` 等业务域名）。
  - 可选模块参数：`removeAllHomeDown`（默认 `true`）、`removeBanner`（默认 `true`）、`debug`（默认 `false`）。
