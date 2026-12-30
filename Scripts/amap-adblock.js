/**
 * 高德地图（AMap）iOS 去广告脚本（Surge）
 *
 * 覆盖接口（基于实测抓包）：
 * 1. amap-aos-info-nogw.amap.com/ws/aos/alimama/splash_screen_rt  -> 实时开屏（http-request 返回空 multipart）
 * 2. m5.amap.com/ws/valueadded/alimama/splash_screen              -> 开屏广告预加载（清空 data.ad）
 * 3. m5.amap.com/ws/faas/amap-navigation/main-page-aiqs           -> 首页右侧「扫街榜」浮球图标（UserAssetsVirtualCard.bizData.newIcon）
 * 4. m5.amap.com/ws/faas/amap-navigation/main-page-assets         -> 首页顶部签到红包等 LBA 广告消息蓝条（pull3.msgs）
 * 5. ai.amap.com/v1/ai_rec/home_qs                                -> 首页下方抽屉 SSE 流（过滤「扫街榜 / 发现附近好店」榜单卡、推广卡及 content_center_feed 入口，保留常去地点/通勤/天气）
 * 6. m5.amap.com/ws/info_bff/contentFeed                          -> 首页「关注/推荐/附近/新鲜事/美食/周末出游」瀑布流 & 我的页面「猜你喜欢」瀑布流
 * 7. m5.amap.com/ws/shield/dsp/profile/index/nodefaasv3           -> 「我的」页面卡片（移除 ContentCenterFeedCard 猜你喜欢，可选移除热门活动/推荐任务/广告横幅）
 */

"use strict";

function parseArgs(raw) {
  const out = {
    removeSplash: true,
    removeRightSaojie: true,
    removeHomeDrawerCards: true,
    removeHomeWeatherCard: true,
    removeHomeFeed: true,
    removeMyGuessLike: true,
    removePopup: true,
    removeMyPromoCards: false,
    debug: false,
  };
  if (!raw || typeof raw !== "string") return out;
  for (const part of raw.split("&")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = decodeURIComponent(part.slice(0, idx).trim());
    const v = decodeURIComponent(part.slice(idx + 1).trim()).toLowerCase();
    if (k in out) {
      out[k] = v === "true" || v === "1" || v === "yes";
    }
  }
  return out;
}

const cfg = parseArgs(typeof $argument === "string" ? $argument : "");
const isResponse = typeof $response !== "undefined" && $response !== null;
const url = (typeof $request !== "undefined" && $request && $request.url) || "";

function log(msg) {
  if (cfg.debug) {
    console.log(`[AMapAdBlock] ${msg}`);
  }
}

// ---------- 1. http-request: 实时开屏 splash_screen_rt ----------
function handleRequest() {
  if (cfg.removeSplash && /\/ws\/aos\/alimama\/splash_screen_rt\b/i.test(url)) {
    const boundary = "amap_adblock_empty_boundary";
    const jsonPayload = JSON.stringify({
      result: "true",
      code: "1",
      message: "Successful.",
      version: "1.0_amap-aos-info-nogw",
      timestamp: String(Math.floor(Date.now() / 1000)),
      data: {
        custom_list: [],
        ad: [],
      },
    });
    const body =
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="jsonData"\r\n\r\n` +
      `${jsonPayload}\r\n` +
      `--${boundary}--\r\n`;

    log("Blocked splash_screen_rt with empty multipart");
    return $done({
      response: {
        status: 200,
        headers: {
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
        },
        body,
      },
    });
  }
  return $done({});
}

// ---------- 2. 首页右侧扫街榜浮球判断 ----------
function isSaojieIcon(obj) {
  if (!obj || typeof obj !== "object") return false;
  const s = JSON.stringify(obj);
  return /saojiebang|扫街榜|rankLanding|fujinhaodian|Native_fuqiu|发现附近好店/i.test(s);
}

// ---------- 3. 首页消息蓝条广告判断 ----------
function isPromoMsg(msg) {
  if (!msg || typeof msg !== "object") return false;
  if (String(msg.is_ad) === "1") return true;
  if (msg.lba_extra) return true;
  const id = String(msg.id || "");
  if (id.includes(":LBA:")) return true;
  const uri = String(msg.actionUri || "");
  if (/AllEndIncentiveTaskCenter|ad_bluetab|neitoujinbi|is_trade_ad/i.test(uri)) return true;
  const text = `${msg.body || ""} ${msg.showBody || ""} ${msg.title || ""}`;
  if (/签到红包|领现金|领金币/.test(text)) return true;
  return false;
}

// ---------- 4. ai_rec/home_qs 抽屉卡片判断 ----------
const SAFE_DRAWER_RE = /常去地点|通勤路线规划|导航接续|QSLocalCardContainer/;
const WEATHER_DRAWER_RE = /分时天气查询工具|今日.{1,10}天气/;
const PROMO_DRAWER_RE = /发现附近好店|高德扫街榜|扫街榜|每日必看的精选榜单|随时发现周边好去处|拆分榜单卡|rankLanding|跨年榜|小吃榜|电影院榜|桌游密玩榜|必吃榜|好店榜|顺风车车主招募卡|成为车主|注册顺风车|为你发现隐藏的好价|低价抢先囤|超划算|商品工具|众验卡|众验主图任务|答题得|帮助他人少走弯路|biz_80032/;

function isSafeDrawerText(str) {
  return SAFE_DRAWER_RE.test(str);
}

function shouldDropDrawerCard(str, fnType) {
  if (cfg.removeHomeWeatherCard && WEATHER_DRAWER_RE.test(str)) return true;
  if (!cfg.removeHomeDrawerCards) return false;
  if (fnType === "biz_80032") return true;
  if (isSafeDrawerText(str)) return false;
  return PROMO_DRAWER_RE.test(str);
}

function handleHomeQsSSE(rawBody) {
  if (!cfg.removeHomeDrawerCards && !cfg.removeHomeWeatherCard && !cfg.removeHomeFeed) return null;

  // 兼容 \r\n\r\n 与 \n\n 分隔
  const sep = rawBody.includes("\r\n\r\n") ? "\r\n\r\n" : "\n\n";
  const lineSep = sep === "\r\n\r\n" ? "\r\n" : "\n";
  const rawBlocks = rawBody.split(/\r?\n\r?\n/);

  let modified = false;
  let droppedContentFeed = false;
  let droppedCards = 0;
  let seqCounter = 1;
  const keptBlocks = [];

  for (const block of rawBlocks) {
    if (!block.trim()) continue;

    const lines = block.split(/\r?\n/);
    let dataLineIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith("data:")) {
        dataLineIdx = i;
        break;
      }
    }

    if (dataLineIdx < 0) {
      keptBlocks.push(block);
      continue;
    }

    const prefix = lines[dataLineIdx].startsWith("data: ") ? "data: " : "data:";
    const jsonText = lines[dataLineIdx].slice(prefix.length).trim();
    if (!jsonText || jsonText === "{}") {
      keptBlocks.push(block);
      continue;
    }

    let evt;
    try {
      evt = JSON.parse(jsonText);
    } catch {
      keptBlocks.push(block);
      continue;
    }

    const cd = evt && evt.component && evt.component.data;
    const modType = cd && cd.module_type;
    const subType = cd && cd.sub_type;

    // A. 移除首页下方内容信息流入口（关注/推荐/附近/新鲜事/美食/周末出游）
    if (
      cfg.removeHomeFeed &&
      (modType === "content_center_feed" || subType === "content_center_feed")
    ) {
      droppedContentFeed = true;
      modified = true;
      log(`home_qs dropped content_center_feed (orig seq=${evt.seq})`);
      continue;
    }

    // B. 过滤首页下方抽屉中的扫街榜/发现附近好店、推广卡片与方块天气卡（仅针对 qs_feeds）
    if ((cfg.removeHomeDrawerCards || cfg.removeHomeWeatherCard) && modType === "qs_feeds") {
      const container = cd && cd.data && cd.data.modules && cd.data.modules.AiCardContainer_0;
      const containerData = container && container.data;
      const fnType = containerData && containerData.functionType;
      const wholeStr = JSON.stringify(cd);

      if (containerData && Array.isArray(containerData.list) && containerData.list.length > 0) {
        const before = containerData.list.length;
        const containerTitle = String(containerData.title || "");
        if (shouldDropDrawerCard(containerTitle, fnType)) {
          droppedCards += before;
          modified = true;
          log(`home_qs dropped qs_feeds container title="${containerTitle}" fn=${fnType || ""}`);
          continue;
        }
        containerData.list = containerData.list.filter((item) => {
          const itemStr = JSON.stringify(item);
          return !shouldDropDrawerCard(itemStr, fnType);
        });
        const removedHere = before - containerData.list.length;
        if (removedHere > 0) {
          droppedCards += removedHere;
          modified = true;
          if (containerData.list.length === 0) {
            log(`home_qs dropped empty qs_feeds block (orig seq=${evt.seq})`);
            continue;
          }
        }
      } else if (shouldDropDrawerCard(wholeStr, fnType)) {
        droppedCards += 1;
        modified = true;
        log(`home_qs dropped promo qs_feeds block (orig seq=${evt.seq})`);
        continue;
      }
    }

    // 如果移除了 content_center_feed，在终止帧标记 has_more=false，避免反复翻页拉取
    if (evt.is_done === true && droppedContentFeed && evt.has_more === true) {
      evt.has_more = false;
      modified = true;
    }

    // 重新连续编号 seq（保持 SSE 协议严谨）
    if (typeof evt.seq === "string" || typeof evt.seq === "number") {
      const nextSeq = typeof evt.seq === "number" ? seqCounter : String(seqCounter);
      if (evt.seq !== nextSeq) {
        evt.seq = nextSeq;
        modified = true;
      }
      seqCounter += 1;
    }

    lines[dataLineIdx] = `${prefix}${JSON.stringify(evt)}`;
    keptBlocks.push(lines.join(lineSep));
  }

  if (!modified) return null;
  log(`home_qs cleaned: droppedCards=${droppedCards}, droppedContentFeed=${droppedContentFeed}`);
  return keptBlocks.join(sep) + sep;
}

// ---------- 5. http-response 统一入口 ----------
function handleResponse() {
  const body = $response.body;
  if (!body || typeof body !== "string") return $done({});

  // 5.1 ai.amap.com/v1/ai_rec/home_qs (SSE 流式响应)
  if (/ai\.amap\.com\/v1\/ai_rec\/home_qs\b/i.test(url)) {
    const cleanedSSE = handleHomeQsSSE(body);
    return cleanedSSE !== null ? $done({ body: cleanedSSE }) : $done({});
  }

  // 其余接口均为 JSON
  let obj;
  try {
    obj = JSON.parse(body);
  } catch {
    return $done({});
  }

  let modified = false;

  // 5.2 开屏预加载: m5.amap.com/ws/valueadded/alimama/splash_screen
  if (/\/ws\/valueadded\/alimama\/splash_screen\b/i.test(url)) {
    if (cfg.removeSplash && obj && obj.data && typeof obj.data === "object") {
      if (Array.isArray(obj.data.ad) && obj.data.ad.length > 0) {
        log(`splash_screen cleared ${obj.data.ad.length} ads`);
        obj.data.ad = [];
        modified = true;
      }
      if (Array.isArray(obj.data.custom_list) && obj.data.custom_list.length > 0) {
        obj.data.custom_list = [];
        modified = true;
      }
    }
  }

  // 5.3 首页右侧「扫街榜」浮球图标: m5.amap.com/ws/faas/amap-navigation/main-page-aiqs
  else if (/\/ws\/faas\/amap-navigation\/main-page-aiqs\b/i.test(url)) {
    if (obj && obj.data && typeof obj.data === "object") {
      if (cfg.removeRightSaojie && Array.isArray(obj.data.mapBizList)) {
        for (const item of obj.data.mapBizList) {
          if (!item || !item.bizData || typeof item.bizData !== "object") continue;
          if (item.bizData.newIcon && isSaojieIcon(item.bizData.newIcon)) {
            log(`main-page-aiqs disabled right saojie icon (${item.dataKey})`);
            // 显式下发 switch="0" 覆盖客户端本地缓存，避免删字段后回退显示默认扫街榜浮球
            item.bizData.newIcon = {
              aosBizType: 0,
              icon: "",
              lottieUrl: "",
              name: "",
              scheme: "",
              switch: "0",
              userGroupType: "",
              widgetType: 0,
            };
            modified = true;
          }
        }
      }
      if (cfg.removeHomeDrawerCards && Array.isArray(obj.data.cardList) && obj.data.cardList.length > 0) {
        const before = obj.data.cardList.length;
        obj.data.cardList = obj.data.cardList.filter((c) => !isSaojieIcon(c));
        if (obj.data.cardList.length !== before) {
          log(`main-page-aiqs filtered ${before - obj.data.cardList.length} cardList items`);
          modified = true;
        }
      }
    }
  }

  // 5.3b AOCS 云控配置: m5.amap.com/ws/shield/frogserver/aocs/updatable/*
  //      通过 status=1 + 空 value 强制覆写客户端本地缓存（清除右中红圈「扫街榜 2026」运营图层等）
  else if (/\/ws\/shield\/frogserver\/aocs\/updatable\b/i.test(url)) {
    if (obj && obj.data && typeof obj.data === "object") {
      const clearKeys = [];
      if (cfg.removeRightSaojie) {
        clearKeys.push("operation_layer", "MaphomeOperateConfig", "floating_window");
      }
      if (cfg.removeSplash) {
        clearKeys.push("SplashScreenControl", "splashscreen", "splashview_config");
      }
      let cleared = 0;
      for (const k of clearKeys) {
        if (obj.data[k] && typeof obj.data[k] === "object") {
          obj.data[k] = { status: 1, version: "", value: "" };
          cleared += 1;
          modified = true;
        }
      }
      if (cleared > 0) {
        log(`aocs/updatable force-cleared ${cleared} config key(s)`);
      }
    }
  }

  // 5.4 首页顶部推广消息蓝条: m5.amap.com/ws/faas/amap-navigation/main-page-assets
  else if (/\/ws\/faas\/amap-navigation\/main-page-assets\b/i.test(url)) {
    if (cfg.removePopup && obj && obj.data && obj.data.pull3 && Array.isArray(obj.data.pull3.msgs)) {
      const before = obj.data.pull3.msgs.length;
      obj.data.pull3.msgs = obj.data.pull3.msgs.filter((m) => !isPromoMsg(m));
      if (obj.data.pull3.msgs.length !== before) {
        log(`main-page-assets removed ${before - obj.data.pull3.msgs.length} promo msgs`);
        modified = true;
      }
    }
  }

  // 5.5 内容信息流: m5.amap.com/ws/info_bff/contentFeed
  //     - 含 modules.header（关注/推荐/附近/新鲜事/美食/周末出游）为首页底部信息流
  //     - 不含 modules.header 为「我的」页面「猜你喜欢」瀑布流
  else if (/\/ws\/info_bff\/contentFeed\b/i.test(url)) {
    if (obj && obj.data && typeof obj.data === "object") {
      const modules = obj.data.modules || {};
      const isHomeFeed = Boolean(modules.header);
      const shouldClean = isHomeFeed ? cfg.removeHomeFeed : cfg.removeMyGuessLike;

      if (shouldClean) {
        if (modules.header) {
          if (modules.header.data && Array.isArray(modules.header.data.list)) {
            modules.header.data.list = [];
          }
          delete modules.header;
          modified = true;
        }
        if (modules.waterfall && modules.waterfall.data && Array.isArray(modules.waterfall.data.list)) {
          if (modules.waterfall.data.list.length > 0) {
            modules.waterfall.data.list = [];
            modified = true;
          }
        }
        if (modules.banner) {
          delete modules.banner;
          modified = true;
        }
        if (modules.list && modules.list.data && Array.isArray(modules.list.data.list)) {
          modules.list.data.list = [];
          modified = true;
        }
        if (obj.data.regions && typeof obj.data.regions === "object") {
          obj.data.regions = {
            waterfall: [],
            header: [],
            list: [],
            content: [],
          };
          modified = true;
        }
        if (modified) {
          log(`contentFeed cleared (${isHomeFeed ? "home" : "mine"})`);
        }
      }
    }
  }

  // 5.6 「我的」页面: m5.amap.com/ws/shield/dsp/profile/index/nodefaasv3
  else if (/\/ws\/shield\/dsp\/profile\/index\/nodefaasv3\b/i.test(url)) {
    if (obj && obj.data && Array.isArray(obj.data.cardList)) {
      const before = obj.data.cardList.length;
      obj.data.cardList = obj.data.cardList.filter((card) => {
        if (!card || typeof card !== "object") return true;
        const key = String(card.dataKey || "");
        const type = String(card.dataType || "");

        // 猜你喜欢入口卡片
        if (cfg.removeMyGuessLike && (key === "ContentCenterFeedCard" || type === "ContentCenterFeedCard")) {
          return false;
        }

        // 可选移除我的页面活动横幅 / 推荐任务 / 热门活动卡片
        if (
          cfg.removeMyPromoCards &&
          /^(CommonActivityCard|MineMemberRecommendTaskCard|PopularActivitiesCard)/.test(key || type)
        ) {
          return false;
        }

        return true;
      });

      if (obj.data.cardList.length !== before) {
        log(`profile/nodefaasv3 removed ${before - obj.data.cardList.length} cards`);
        modified = true;
      }
    }
  }

  return modified ? $done({ body: JSON.stringify(obj) }) : $done({});
}

if (isResponse) {
  handleResponse();
} else {
  handleRequest();
}
