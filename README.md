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

### 京东去广告
- **模块文件**：`Modules/JDAdBlock.sgmodule`
- **脚本文件**：`Scripts/jd-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/JDAdBlock.sgmodule
  ```
- **核心特性**：
  - 清除京东开屏广告（`start` / `queryMaterialAdverts`）。
  - 移除首页右上角轮换推广小模块（`welcomeHome` 中的 `promotionTabs`），并移除首页中部图标栏与推广卡片（`dynamicIcon` 图标栏、`hybrid` 国家补贴/品质生活/9.9包邮/直播/大促横幅），保留顶部导航、搜索栏、分类栏与下方商品瀑布流。
  - 移除「我的」页面「邀您来调研」NPS 悬浮框（`floatLayer`）、左上角点评条（`newsInfo`）、大促横幅与签到开盲盒推广卡（`bigSaleFloor` / `cardList` / `cardListStatic`）以及底部「为你推荐 / 潮流好货」（`recommendfloor` / `uniformRecommend0`），保留头像/会员、优惠券/京豆/权益与订单/钱包板块。
  - 移除「消息」页面底部可上下拉的商品推荐抽屉（关闭 `basicConfig` 中 `JDMessage` 的 `recommendfloor` / `recommendfeeds` / `stickyFoldBar` 总开关与 `msgConfig` 中的 `feedStickyBottom`，并清空消息中心专属的 `uniformRecommend*` 推荐流，不影响首页与我的页面）。
  - 彻底静音底部工具栏「逛」模块：在保留 5 格原生底栏（避免客户端回退默认配置）的前提下，关闭 `readCustomSurfaceList` 中 `find` 的角标/推广素材/动效，并清理 `cornerCarousel` 轮播预加载与 `getBubbleInfo` 红点气泡。
  - **流畅度与完整度可切换开关（`privateTcpPolicy`）**：
    - **默认 `DIRECT`（轻量流畅模式）**：放行 `api.m.jd.com:443` 的私有非 HTTPS 通道与 QUIC，首页瀑布流滑动零卡顿；仅拦截广告追踪域名（`im-x` / `dsp-x` / `bdsp.x` / `jzt` / `janapi`）、HTTPDNS 及少量走 HTTPS 的接口（如底栏「逛」图标配置），开屏与首页/我的/消息页面净化不生效。
    - **改为 `REJECT-NO-DROP`（完整去广告模式）**：阻断 `api.m.jd.com:443` 私有通道强制回退标准 HTTPS，以上全部开屏与界面净化生效，但京东客户端每次翻页前会重试私有通道，首页下拉加载会多约 1 秒停顿。
  - 可选模块参数：`privateTcpPolicy`（默认 `DIRECT`，完整去广告填 `REJECT-NO-DROP`）、`removeSplash`、`removeHomeTopRight`、`removeHomeMiddle`、`removeMySurvey`、`removeMyPromo`、`removeMyRecommend`、`muteGuangTab`、`removeMsgRecommend`（默认均 `true`）、`debug`（默认 `false`）。

### 淘宝去广告
- **模块文件**：`Modules/TaobaoAdBlock.sgmodule`
- **脚本文件**：`Scripts/taobao-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/TaobaoAdBlock.sgmodule
  ```
- **核心特性**：
  - 清除淘宝开屏广告与首页弹窗（`mtop.taobao.wireless.home.splash.awesome.get` 及首页 `topViewSplashSection` / `homePagePopDatas`）。
  - 净化淘宝首页（`mtop.taobao.wireless.home.newface.awesome.newget` / `.get`，同时覆盖全量 `base` 与增量 `delta` 下发）：
    - 移除顶部搜索栏下方的「阿里拍卖 / 淘工厂」整块图标区（`icon_and_miniapp*` / `dojo_icons`）。
    - 移除「淘宝直播 / 百亿补贴 / 淘宝秒杀」三宫格卡片（`recommend_gongge_*` / `gongge_facex`）。
    - 移除「冬焕新」及同类大促活动插卡（`*zhuhuichang*` / `activity_algo` / `campaign_insert_card`）。
  - 彻底静音底部工具栏「视频」Tab：清除 `mtop.guge.guangguang.redpoint` 的封面替换图标、红点、直播角标与预加载，并移除 `mtop.taobao.upp.service.gateway` 中 `tab2` 的底栏异形动效与角标。
  - 移除「我的淘宝」底部「猜你喜欢 / 社区广场」（`basementTip`）与「领券中心」（`couponCardModule`）；完整支持新版 `mtop.taobao.reborn.mclaren.stream` 的 **SSE (`text/event-stream`)** 流式响应。
  - 仅针对淘宝 UA 拦截明文 AMDC 调度（`/amdc/mobileDispatch`，含域名与直连 IP），配合 MTOP 域名与阿里核心网关网段（放行 `msgacs` 推送段 `59.82.120.0/22`）的非 TLS 私有 `0-RTT` TCP/QUIC 降级及 `zstd` 剥离，实现纯域名 MITM（`guide-acs.m.taobao.com`、`trade-acs.m.taobao.com`、`acs.m.taobao.com`），不干扰高德地图/支付宝等其他阿里系 App，也无需重装清缓存。
  - 可选模块参数：`removeSplash`、`removeHomeIcons`、`removeHomeGongge`、`removeHomeCampaign`、`muteVideoTab`、`removeMyBasement`、`removeMyCoupon`（默认均 `true`）、`debug`（默认 `false`）。

### MEGA 去广告
- **模块文件**：`Modules/MegaAdBlock.sgmodule`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/MegaAdBlock.sgmodule
  ```
- **核心特性**：
  - 精准拦截 MEGA iOS 底部第三方广告横幅（Google AdMob：`doubleclick*.net`、`googlesyndication*.com`、`2mdn*.net`、`adtrafficquality.google`、`fundingchoicesmessages.google.com`、`app-ads-services.com`），使用 `REJECT-NO-DROP` 立即返回拒绝使客户端立刻折叠底部广告位，不留空条也不阻塞加载。
  - 纯 `[Rule]` 模块，无需 MITM 与脚本，零性能损耗，完全兼容 MEGA 业务接口（`g.api.mega.co.nz`）的 SSL 证书锁定（Certificate Pinning）。
  - 说明：首页中部的蓝色 `Transfer.it` 官方推广卡片由证书锁定通道或客户端本地下发，无法通过代理移除，直接点击卡片右上角 `×` 关闭即可。

### 大麦去广告
- **模块文件**：`Modules/DamaiAdBlock.sgmodule`
- **脚本文件**：`Scripts/damai-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/DamaiAdBlock.sgmodule
  ```
- **核心特性**：
  - 清除大麦开屏广告与预加载广告（`mtop.damai.wireless.home.welcome`、`mtop.film.independentadvertiseapi.querypreloadadvlist`、`mtop.damai.wireless.home.startupconfig`）。
  - 清除首页及全站弹窗/视频弹窗与顶部动效（`mtop.damai.mec.popup.get`、`mtop.damai.wireless.home.appglobalconfig` 及启动调度页 `dm_startup_dispatch_b`）。
  - 清除首页悬浮广告/导航动效与侧边 AI 浮窗（`mtop.damai.wireless.home.float` 及首页 `pioneer_home` 顶部 `aiUrl` / `aiLottie*`）。
  - 精准移除大麦 VIP 会员中心全屏推广大弹窗（`mtop.film.pfusercenter.membercenter.get.v2` 中的 `member_center_popup_v2` / type `8035`），完整保留会员等级、权益卡片与积分商城。
  - 仅针对大麦 `appkey=23782110` 拦截明文 AMDC 调度（零干扰淘宝/高德地图/支付宝），配合 MTOP 网关及裸 IP 段（放行 `msgacs` 推送段）非 TLS `0-RTT` / QUIC 降级与 `zstd` 剥离，确保稳定纯域名 MITM。
  - 可选模块参数：`removeSplash`、`removePopup`、`removeFloat`、`removeVipPopup`（默认均 `true`）、`removeHomeBanner`（首页推广大横幅，默认 `false`）、`debug`（默认 `false`）。

### 淘宝闪购去广告
- **模块文件**：`Modules/TaobaoShangouAdBlock.sgmodule`
- **脚本文件**：`Scripts/taobao-shangou-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/TaobaoShangouAdBlock.sgmodule
  ```
- **核心特性**：
  - 清除淘宝闪购（原饿了么）开屏广告与闪屏联动首页腰封广告（如「周三吃鸡选老乡鸡」等 `spotlight` 横幅）：同时清空 `mtop.alsc.eleme.bootup.screen.data.get` 的冷启动选片（`campaignId`）与后台预加载列表（`items`），无需重装清缓存即可生效。
  - 移除首页右下角悬浮窗（`suspension_template`）、悬浮红包（`home_float_redpacket_v1`）与底栏气泡引导（`bottomTabGuideV2`）。
  - 静音恼人组件动画：
    - 冻结首页「超抢手 / 到店团购」双卡（`miniapp_xsd_super_subsidy_new`）的自动翻滚轮播动画（每卡仅保留首项静态展示）。
    - 移除金刚位图标区（`miniapp_xsd_kingkong_new`）的 APNG 促销动图（`promotionalAnimation`）与浮动角标（`kingKongTag`）。
    - 移除首页二楼下拉引导动效（`home_secondFloor_guide_template`）与顶部导航 Lottie 动效（`home_navigation_atmosphere`）。
    - 将底栏「AI点外卖」（`mtop.alsc.eleme.bottomtab`）的 Lottie 动画图标替换为原生静态 PNG，并清除 `AICHAT` 的 APNG 轮换动效。
  - 屏蔽天降红包、启动领券与「我的」页面营销弹窗（`trigger.opportunity.query`、`trigger.respond.v2`、`upp.tbet.send`、`queryminecenter`）。
  - 仅针对淘宝闪购（`Host: amdc.m.ele.me` / `eleme` UA）拦截明文 AMDC 调度（零干扰淘宝/大麦/高德/支付宝），并阻断 `waimai-guide.ele.me`、`shopping.ele.me` 及 `58.221.0.0/16` 等阿里网关段的非 TLS `0-RTT` TCP 与 QUIC。
  - 可选模块参数：`removeSplash`、`removeFloat`、`removeAnimations`、`removePopup`（默认均 `true`）、`removeFeedAds`（隐藏商家列表「广告」推广店，默认 `false`）、`debug`（默认 `false`）。

### BeautyCam（美颜相机）去广告
- **模块文件**：`Modules/BeautyCamAdBlock.sgmodule`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/BeautyCamAdBlock.sgmodule
  ```
- **核心特性**：
  - 拦截美图自家广告中台及其容灾备用域名（`adui.tg.meitu.com`、`adui.meitubase.com`、`rabbit.tg.meitu.com`、`rb-tg.meitubase.com`、`mea.meitudata.com`）与广告聚合策略（`tatstm.com`、`api.firwinds.site`）。
  - 全面拦截 BeautyCam 接入的第三方广告 SDK（穿山甲/Pangle、优量汇 GDT、百度百青藤、AppLovin、Google AdMob、Moloco、Inneractive、InMobi），使用 `REJECT-NO-DROP` 让广告位立即失败折叠，彻底消除开屏广告与全屏弹窗广告。
  - 纯 `[Rule]` 模块，无需 MITM 与脚本，零性能损耗，完全兼容核心业务域名 `api.meiyan.com` 的 SSL 证书锁定（Certificate Pinning）。
  - 说明：首页顶部轮播动图卡片（如「马上拍」主题轮播）由启用证书锁定的 `api.meiyan.com` 下发，且素材与滤镜共用 `my-material` CDN，无法通过代理无损移除。

### 中国联通去广告
- **模块文件**：`Modules/ChinaUnicomAdBlock.sgmodule`
- **脚本文件**：`Scripts/china-unicom-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/ChinaUnicomAdBlock.sgmodule
  ```
- **核心特性**：
  - 清除中国联通开屏广告：关闭 `getclientconfig.htm`（`adMaxTime` / `startMaxTime` / `tencentAdvertFlag`）与 `queryIndexCfig`（`kaiPingShowFlag`）中的开屏开关、清空 `topAdGet`，并拦截穿山甲/优量汇/百度等第三方开屏广告 SDK 及 `smartad.10010.com` 等自有广告域。
  - 清除首页与「我的」页面右上角闪动 GIF 推广图标（如「10元」红包/签到）：净化共用接口 `mobileserviceNine/api/v1/index/queryCfig`（`signImg` / `signedImg` / `pageListItem`）、`queryIndexCfig` 与 `navHome` 顶部动图。
  - 移除首页右侧悬浮「AI客服 / 通通」机器人组件（`fuInter` 中的 `HomeFusion.fuchuangAdv_A8`）。
  - 拦截首页弹窗（`homePopUpActivityNew.htm`、`queryPushMessage`、`getCustomerManagerWindow`）。
  - 净化首页及「我的」推广模块：移除顶部「您的套餐待升级」大背景推广图（`HomeFusion.backGroundQuery`）、服务提醒推广条（`serviceReminder`）、「年终大促 · 套餐试用送话费」卡片（`query517Active`）、底栏「送话费」推广图标（`HomeFusion.bottomLabel.bottomMallKey`）及「我的」文案广告（`copywritingAdvertisement`），保留余额/流量/语音/积分卡片及话费/充值/查账单等核心功能。
  - 可选模块参数：`removeSplash`、`removePopup`、`removeFloat`、`removeTopFlashIcon`、`removeHomeHeaderAd`、`removeHomePromo`（默认均 `true`）、`debug`（默认 `false`）。

### 高德地图去广告
- **模块文件**：`Modules/AMapAdBlock.sgmodule`
- **脚本文件**：`Scripts/amap-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/AMapAdBlock.sgmodule
  ```
- **核心特性**：
  - 清除高德地图开屏广告：`http-request` 直接以空 `multipart/form-data` 短路实时开屏（`amap-aos-info-nogw.amap.com/ws/aos/alimama/splash_screen_rt`，省去 380KB+ 开屏图下载），并清空预加载开屏（`m5.amap.com/ws/valueadded/alimama/splash_screen`）。
  - 移除地图首页右侧「扫街榜」浮球图标（`main-page-aiqs` 中 `UserAssetsVirtualCard.bizData.newIcon` 显式置 `switch: "0"`，并覆写 AOCS 云控 `operation_layer` / `MaphomeOperateConfig` / `floating_window`）。
  - 精准净化首页下方抽屉 **SSE (`text/event-stream`)** 流式卡片（`ai.amap.com/v1/ai_rec/home_qs`）：剔除「扫街榜 / 发现附近好店 / 精选榜单」、方块天气卡片及顺风车车主招募、超划算商品、众验答题等卡片，完整保留常去地点、通勤路线、导航接续（及地图左下角天气角标），并维持连续 `seq` 序号。
  - 移除首页最下方「关注 / 推荐 / 附近 / 新鲜事 / 美食 / 周末出游」内容流：同时拦截 `home_qs` 中的 `content_center_feed` 触发卡片与 `m5.amap.com/ws/info_bff/contentFeed` 响应。
  - 移除「我的」页面「猜你喜欢」：`profile/index/nodefaasv3` 移除 `ContentCenterFeedCard`，并同步清空我的页面 `contentFeed`；完整保留足迹、车主服务（语音包/车标/加油/洗车）与订单/收藏/家人地图等核心卡片。
  - 移除首页顶部签到红包等 LBA 广告消息蓝条（`main-page-assets` 中的 `pull3.msgs`）。
  - 独立配置 `m5.amap.com` / `ai.amap.com` / `amap-aos-info-nogw.amap.com` 的 QUIC 与非 TLS 私有 `0-RTT` 降级规则（放行 `59.82.120.0/22` ACCS 推送段），无需依赖其他模块即可独立运行。
  - 可选模块参数：`removeSplash`、`removeRightSaojie`、`removeHomeDrawerCards`、`removeHomeWeatherCard`、`removeHomeFeed`、`removeMyGuessLike`、`removePopup`（默认均 `true`）、`removeMyPromoCards`（可选移除我的页面活动横幅/推荐任务/热门活动，默认 `false`）、`debug`（默认 `false`）。

### 航旅纵横去广告
- **模块文件**：`Modules/UmetripAdBlock.sgmodule`
- **脚本文件**：`Scripts/umetrip-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/UmetripAdBlock.sgmodule
  ```
- **核心特性**：
  - 使用 Surge `binary-body-mode=true` 原生二进制模式与无损 Protobuf Wire 编解码器（不依赖 `BigInt` / `TextDecoder`，全版本 Surge JSC 兼容），精准净化航旅纵横 `/gateway/api/umetrip/native` 网关响应。
  - 清除开屏广告：清空 `rpid=1000019`（`sns.umetrip.com`）开屏页广告条目与 `fantasy.umetrip.com/bidding` 竞价配置，将 `rpid=1000028`（`umestartup.umetrip.com`）广告超时参数归零，并拦截竞价域、埋点域与第三方开屏 SDK。
  - 清除首页运营弹窗：清空 `rpid=1420002`（`appmsg.umetrip.com`）的「运营中心弹窗」（如燃油费活动弹窗等）及其活动排期。
  - 净化首页探索页（`rpid=1000002`，`umehome.umetrip.com`）：
    - 移除顶部广告 Banner（`首页最新广告位`）。
    - 移除右上角礼包 / 里程积分兑换图标（完整保留右上角消息图标）。
    - 移除下方「新人券包 / 优惠券待领取」横幅（`无行程首页底部条`）。
    - 移除「周年庆活动」「航司政策 / 一元惊喜」等推广活动卡片，完整保留搜索框、主/子金刚位（机票/火车/打车/酒店/航班雷达/值机/行程统计）、发现目的地、本地服务与机场概览。
  - 清除「领礼金」等营销推广红点（`rpid=1900001`，保留正常消息红点）。
  - 可选模块参数：`removeSplash`、`removePopup`、`removeTopBanner`、`removeTopGiftIcon`、`removeBottomCoupon`、`removeHomePromoCards`、`removeRedDotPromo`（默认均 `true`）、`debug`（默认 `false`）。

### 闲鱼去广告
- **模块文件**：`Modules/XianyuAdBlock.sgmodule`
- **脚本文件**：`Scripts/xianyu-adblock.js`
- **模块订阅链接**：
  ```text
  https://raw.githubusercontent.com/Vegas7/Surge-Module/main/Modules/XianyuAdBlock.sgmodule
  ```
- **核心特性**：
  - 清除开屏广告：清空 `mtop.taobao.idlecommerce.splash.ads` 与 `splash.async.ads` 的 `adMap` / `dspList` / `spaceIdMap`，并拦截阿里妈妈 `ifs.tanx.com` 及优量汇/穿山甲/百度开屏广告 SDK。
  - 移除首页右上角签到 / 闲鱼币入口（`mtop.taobao.idle.user.strategy.list` 中的 `BIZ_IDLE_COIN_ENTRANCE_2` / `首页闲鱼币入口氛围`）及首页顶栏动图角标（`home.circle.list`）。
  - 移除首页与同城/搜索信息流广告：精准剔除 `home.nextfresh`（`mamaAD` / `fish_home_advertise_card_d4` / `homeMultiBanner`）、`local.home`（`mamaAD` / `fuxi_biz_card` / `idlefish_local_feed2_marketing`）、`local.home.top` 活动推广卡及搜索结果广告，完整保留所有正常商品卡片（含 `fish_home_tags_item_card_d5` 与 `fish_home_feeds_commodity_card_2`）。
  - 移除「我的」页面彩色卡片（`mtop.idle.user.page.my.adapter` 中的 `CardSection` 神奇鱼塘/闲鱼游戏/免费短剧/现金签到卡片及 `my_fy26_recycle` 回收估价卡），完整保留个人信息、我的交易与常用工具。
  - 移除「我的」页面底部与商品推荐区「猜你喜欢」（`mtop.taobao.idle.item.buy.feeds` / `item.recommend.list` / `playboy.recommend`）。
  - 移除同城页面弹窗与通用悬浮球（`user.strategy.list` & `user.strategy.get` 中的 `FLOAT_LAYER` / `MODAL` / `闲鱼同城首页-POP-通用悬浮球` 及 `activity.query` / `bubble.show`）。
  - 移除同城边栏红色文字角标（`mtop.taobao.idle.local.near.by.corner.info`）与搜索框底纹热词（`idlemtopsearch.search.shade`）。
  - 仅针对闲鱼 `appkey=12431167` 拦截明文 AMDC 调度（零干扰淘宝/大麦/闪购/高德），配合 `acs.m.goofish.com` / `g-acs.m.goofish.com` QUIC 与非 TLS `0-RTT` 降级及 `zstd` 剥离，实现稳定纯域名 MITM。
  - 可选模块参数：`removeSplash`、`removeHomeSign`、`removeFeedAds`、`removeMyColorCards`、`removeGuessLike`、`removeLocalPopup`、`removeLocalRedTag`、`removeSearchShade`（默认均 `true`）、`debug`（默认 `false`）。
