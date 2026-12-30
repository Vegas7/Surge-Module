/**
 * 闲鱼（Xianyu / Goofish）iOS 去广告脚本（Surge）
 *
 * 覆盖接口（基于 iOS 7.29.80 实测抓包）：
 *  1. AMDC 调度 (/amdc/mobileDispatch, appkey=12431167)      -> 仅针对闲鱼拦截，防止下发 QUIC/0-RTT/裸 IP
 *  2. mtop.taobao.idlecommerce.splash.(ads|async.ads)       -> 开屏广告（清空 adMap / dspList / spaceIdMap）
 *  3. mtop.taobao.idle.user.strategy.(list|get)             -> 首页右上签到（首页闲鱼币入口氛围）& 同城弹窗/悬浮球（FLOAT_LAYER/POP）
 *  4. mtop.taobao.idle.activity.query & idle.bubble.show    -> 首页/同城弹窗与气泡
 *  5. mtop.taobao.idlehome.home.nextfresh / community / newitem.page / widget.refresh.get
 *                                                           -> 首页信息流广告（mamaAD / fish_home_advertise_card / homeMultiBanner）
 *  6. mtop.taobao.idlehome.home.circle.list                 -> 首页顶栏动图角标 / 红点
 *  7. mtop.taobao.idle.local.near.by.corner.info            -> 同城边栏红色文字角标
 *  8. mtop.taobao.idle.local.home / home.top / flow.plat.section
 *                                                           -> 同城信息流广告（mamaAD / fuxi_biz_card / marketing）与顶部推广卡
 *  9. mtop.idle.user.page.my.adapter                        -> 我的页面彩色互动卡片（CardSection）与回收估价卡（my_fy26_recycle）
 * 10. mtop.taobao.idle.item.buy.feeds / item.recommend.list / playboy.recommend
 *                                                           -> 我的页面与商品页「猜你喜欢」
 * 11. mtop.taobao.idlemtopsearch.search(.shade|.discover) / item.search.activate
 *                                                           -> 搜索结果广告、搜索底纹热词与热搜
 */

"use strict";

function parseArgs(raw) {
  const out = {
    removeSplash: true,
    removeHomeSign: true,
    removeFeedAds: true,
    removeMyColorCards: true,
    removeGuessLike: true,
    removeLocalPopup: true,
    removeLocalRedTag: true,
    removeSearchShade: true,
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
    console.log(`[XianyuAdBlock] ${msg}`);
  }
}

// ---------- 1. http-request: 闲鱼 AMDC 拦截 + 剥离 zstd ----------
function handleRequest() {
  const headers = ($request && $request.headers) || {};

  // 1.1 仅拦截闲鱼的 AMDC 调度（appkey=12431167 或闲鱼 UA），不干扰其他阿里系 App
  if (/\/amdc\/mobileDispatch\b/i.test(url)) {
    const ua = headers["User-Agent"] || headers["user-agent"] || "";
    const isXianyu =
      /[?&]appkey=12431167(?:&|$)/i.test(url) ||
      /IdleFish|FleaMarket|Goofish/i.test(ua);
    if (isXianyu) {
      log("Blocked Xianyu AMDC mobileDispatch");
      return $done({
        response: {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" },
          body: "{}",
        },
      });
    }
    return $done({});
  }

  // 1.2 剥离 zstd Accept-Encoding，确保 Surge 自动解压 gzip 给响应脚本处理
  const aeKey = Object.keys(headers).find((k) => k.toLowerCase() === "accept-encoding");
  if (aeKey && /zstd/i.test(headers[aeKey])) {
    const nextHeaders = Object.assign({}, headers);
    nextHeaders[aeKey] = "gzip, deflate";
    return $done({ headers: nextHeaders });
  }

  return $done({});
}

// ---------- 2. 辅助判断函数 ----------
function isHomeFeedAd(sec) {
  if (!sec || typeof sec !== "object") return false;
  const tplName = String((sec.template && sec.template.name) || "");
  const cardEnum = String((sec.template && sec.template.cardEnum) || "");
  const cardType = String(
    sec.cardType ||
      (sec.data && sec.data.clickParam && sec.data.clickParam.args && sec.data.clickParam.args.cardType) ||
      ""
  );
  if (cardEnum === "ads") return true;
  if (/^(mamaAD|homeMultiBanner|banner|fuxi_biz_card|ad)$/i.test(cardType)) return true;
  if (/advertise|mamaAD|multiBanner|feed2_marketing/i.test(tplName)) return true;
  return false;
}

function isSignStrategy(s) {
  if (!s || typeof s !== "object") return false;
  const d = s.data || {};
  const g = (d.renderMap && d.renderMap.general) || {};
  const text = `${d.name || ""} ${g.name || ""} ${g.type || ""} ${JSON.stringify(d.renderMap && d.renderMap.data || {})}`;
  return /BIZ_IDLE_COIN_ENTRANCE|首页闲鱼币|fish_coin_game|签到/i.test(text);
}

function isPopupStrategy(s) {
  if (!s || typeof s !== "object") return false;
  const d = s.data || {};
  const g = (d.renderMap && d.renderMap.general) || {};
  const text = `${d.name || ""} ${g.name || ""} ${g.type || ""} ${g.style || ""} ${g.url || ""}`;
  return /FLOAT_LAYER|MODAL|POP|弹窗|悬浮球|floatball|idlefish-pop/i.test(text);
}

// ---------- 3. http-response 统一入口 ----------
function handleResponse() {
  const body = $response.body;
  if (!body || typeof body !== "string") return $done({});

  let obj;
  try {
    obj = JSON.parse(body);
  } catch {
    return $done({});
  }
  if (!obj || typeof obj !== "object") return $done({});

  let modified = false;
  const data = obj.data;

  // 3.1 开屏广告: mtop.taobao.idlecommerce.splash.(ads|async.ads)
  if (/\/gw\/mtop\.taobao\.idlecommerce\.splash\.(ads|async\.ads)\//i.test(url)) {
    if (cfg.removeSplash && data && typeof data === "object") {
      data.adMap = {};
      data.dspList = [];
      if ("spaceIdMap" in data) data.spaceIdMap = {};
      modified = true;
      log("splash.ads: cleared adMap / dspList / spaceIdMap");
    }
  }

  // 3.2 广告曝光上报: mtop.idle.ad.expose
  else if (/\/gw\/mtop\.idle\.ad\.expose\//i.test(url)) {
    if (cfg.removeFeedAds || cfg.removeSplash) {
      obj.data = {};
      modified = true;
    }
  }

  // 3.3 首页右上签到 + 同城弹窗/悬浮球: mtop.taobao.idle.user.strategy.list
  else if (/\/gw\/mtop\.taobao\.idle\.user\.strategy\.list\//i.test(url)) {
    if (cfg.removeHomeSign && cfg.removeLocalPopup) {
      obj.data = {};
      log("user.strategy.list: cleared all sign/popup strategies");
      modified = true;
    } else if (data && Array.isArray(data.strategies) && data.strategies.length > 0) {
      const before = data.strategies.length;
      data.strategies = data.strategies.filter((s) => {
        if (cfg.removeHomeSign && isSignStrategy(s)) return false;
        if (cfg.removeLocalPopup && isPopupStrategy(s)) return false;
        return true;
      });
      if (data.strategies.length !== before) {
        log(`user.strategy.list: removed ${before - data.strategies.length} strategy item(s)`);
        modified = true;
      }
    }
  }

  // 3.4 同城弹窗/悬浮球详情: mtop.taobao.idle.user.strategy.get
  else if (/\/gw\/mtop\.taobao\.idle\.user\.strategy\.get\//i.test(url)) {
    if (data && data.strategy) {
      if (
        (cfg.removeLocalPopup && isPopupStrategy(data.strategy)) ||
        (cfg.removeHomeSign && isSignStrategy(data.strategy))
      ) {
        delete data.strategy;
        log("user.strategy.get: removed popup/sign strategy");
        modified = true;
      }
    }
  }

  // 3.5 活动弹窗 & 气泡: mtop.taobao.idle.activity.query / mtop.taobao.idle.bubble.show
  else if (/\/gw\/mtop\.taobao\.idle\.(activity\.query|bubble\.show)\//i.test(url)) {
    if ((cfg.removeLocalPopup || cfg.removeLocalRedTag) && data && typeof data === "object") {
      if ("pop" in data && data.pop !== "false") {
        data.pop = "false";
        modified = true;
      }
      if (Object.keys(data).length > 0 && /bubble\.show/i.test(url)) {
        obj.data = {};
        modified = true;
        log("bubble.show: cleared bubble");
      }
    }
  }

  // 3.6 首页主信息流 / 上新 / 社区 / 顶部挂件刷新
  else if (
    /\/gw\/mtop\.taobao\.idlehome\.(home\.(nextfresh|newitem\.page|community)|widget\.refresh\.get)\//i.test(
      url
    )
  ) {
    if (cfg.removeFeedAds && data && typeof data === "object") {
      if (Array.isArray(data.homeTopList) && data.homeTopList.length > 0) {
        const before = data.homeTopList.length;
        data.homeTopList = data.homeTopList.filter((x) => x && x.sectionType === "kingkongDo");
        if (data.homeTopList.length !== before) {
          log(`homeTopList: removed ${before - data.homeTopList.length} non-kingkong section(s)`);
          modified = true;
        }
      }
      if (Array.isArray(data.sections) && data.sections.length > 0) {
        const before = data.sections.length;
        data.sections = data.sections.filter((sec) => !isHomeFeedAd(sec));
        if (data.sections.length !== before) {
          log(`home.sections: removed ${before - data.sections.length} ad card(s)`);
          modified = true;
        }
      }
      if (Array.isArray(data.feedsList) && data.feedsList.length > 0) {
        const before = data.feedsList.length;
        data.feedsList = data.feedsList.filter((sec) => !isHomeFeedAd(sec));
        if (data.feedsList.length !== before) {
          log(`home.feedsList: removed ${before - data.feedsList.length} ad card(s)`);
          modified = true;
        }
      }
    }
  }

  // 3.7 首页顶栏圈子与动图角标: mtop.taobao.idlehome.home.circle.list
  else if (/\/gw\/mtop\.taobao\.idlehome\.home\.circle\.list\//i.test(url)) {
    if ((cfg.removeHomeSign || cfg.removeLocalRedTag) && data && typeof data === "object") {
      const cleanTabList = (list) => {
        if (!Array.isArray(list)) return;
        for (const item of list) {
          const si = item && item.showInfo;
          if (!si || typeof si !== "object") continue;
          if (si.rightTagImage && (si.rightTagImage.url || si.rightTagImage.lightUrl)) {
            si.rightTagImage = { lightUrl: "", selectUrl: "", url: "" };
            modified = true;
          }
          if (si.titleImage && (si.titleImage.url || si.titleImage.lightUrl)) {
            si.titleImage.url = "";
            si.titleImage.lightUrl = "";
            delete si.titleImage.width;
            delete si.titleImage.height;
            modified = true;
          }
          if (si.showDot === true || si.showDot === "true") {
            si.showDot = "false";
            modified = true;
          }
        }
      };
      cleanTabList(data.headList);
      cleanTabList(data.circleList);
      if (data.next) {
        cleanTabList(data.next.headList);
        cleanTabList(data.next.circleList);
      }
      if (modified) log("circle.list: stripped animated tag images & dots");
    }
  }

  // 3.8 同城边栏红色文字角标: mtop.taobao.idle.local.near.by.corner.info
  else if (/\/gw\/mtop\.taobao\.idle\.local\.near\.by\.corner\.info\//i.test(url)) {
    if (cfg.removeLocalRedTag && data && typeof data === "object" && Object.keys(data).length > 0) {
      obj.data = {};
      modified = true;
      log("local.near.by.corner.info: cleared sidebar red tag");
    }
  }

  // 3.9 同城信息流 & 顶部活动卡: mtop.taobao.idle.local.home / home.top / flow.plat.section
  else if (/\/gw\/mtop\.taobao\.idle\.local\.(home(\.top)?|flow\.plat\.section)\//i.test(url)) {
    if (cfg.removeFeedAds && data && typeof data === "object") {
      if (Array.isArray(data.sections) && data.sections.length > 0) {
        const before = data.sections.length;
        data.sections = data.sections.filter((sec) => !isHomeFeedAd(sec));
        if (data.sections.length !== before) {
          log(`local.home: removed ${before - data.sections.length} ad/marketing card(s)`);
          modified = true;
        }
      }
      const comps = data.data && Array.isArray(data.data.components) ? data.data.components : null;
      if (comps && comps.length > 0) {
        const before = comps.length;
        data.data.components = comps.filter((c) => {
          if (!c || typeof c !== "object") return true;
          // 保留同城金刚位，移除活动营销入口卡（如 fish_home_activity_enter_cardV1）
          if (c.key && /activity_enter|banner|ad/i.test(c.key)) return false;
          return true;
        });
        if (data.data.components.length !== before) {
          log(`local.home.top: removed ${before - data.data.components.length} promo component(s)`);
          modified = true;
        }
      }
    }
  }

  // 3.10 「我的」页面彩色推广卡片 & 猜你喜欢入口开关: mtop.idle.user.page.my.adapter
  else if (/\/gw\/mtop\.idle\.user\.page\.my\.adapter\//i.test(url)) {
    if (data && typeof data === "object") {
      // 关闭「我的」页面底部「猜你喜欢」标题与瀑布流容器（移除 ability 中的 "feeds"）
      if (cfg.removeGuessLike && Array.isArray(data.ability) && data.ability.includes("feeds")) {
        data.ability = data.ability.filter((a) => a !== "feeds");
        log("my.adapter: removed 'feeds' from data.ability (hides Guess You Like header)");
        modified = true;
      }
      if (
        cfg.removeMyColorCards &&
        data.container &&
        Array.isArray(data.container.sections)
      ) {
        const before = data.container.sections.length;
        data.container.sections = data.container.sections.filter((sec) => {
          if (!sec || typeof sec !== "object") return true;
          const tplName = String((sec.template && sec.template.name) || "");
          const expArg1 = String((sec.exposureParam && sec.exposureParam.arg1) || "");
          // 移除「神奇鱼塘 / 闲鱼游戏 / 免费短剧 / 现金签到」彩色互动卡片区块
          if (expArg1 === "CardSection" || (!tplName && sec.item && (sec.item.card || sec.item.coin))) {
            return false;
          }
          // 移除彩色回收估价推广卡片（my_fy26_recycle / RECYCLE_SPU）
          if (/recycle/i.test(tplName) || expArg1 === "RECYCLE_SPU") {
            return false;
          }
          return true;
        });
        if (data.container.sections.length !== before) {
          log(`my.adapter: removed ${before - data.container.sections.length} color/promo card section(s)`);
          modified = true;
        }
      }
    }
  }

  // 3.11 猜你喜欢: mtop.taobao.idle.item.buy.feeds / item.recommend.list / playboy.recommend
  else if (
    /\/gw\/mtop\.taobao\.idle\.(item\.(buy\.feeds|recommend\.list)|playboy\.recommend)\//i.test(url)
  ) {
    if (cfg.removeGuessLike && data && typeof data === "object") {
      if (Array.isArray(data.sections) && data.sections.length > 0) {
        data.sections = [];
        modified = true;
      }
      if (Array.isArray(data.cardList) && data.cardList.length > 0) {
        data.cardList = [];
        modified = true;
      }
      if (Array.isArray(data.items) && data.items.length > 0) {
        data.items = [];
        modified = true;
      }
      if ("nextPage" in data) {
        data.nextPage = "false";
        modified = true;
      }
      if ("feedsCount" in data) {
        data.feedsCount = "0";
        modified = true;
      }
      if (modified) log("guessLike: cleared recommend/buy feeds");
    }
  }

  // 3.12 搜索广告 & 底纹热词: mtop.taobao.idlemtopsearch.*
  else if (/\/gw\/mtop\.taobao\.idlemtopsearch\.search\//i.test(url)) {
    if (cfg.removeFeedAds && data && typeof data === "object") {
      if (Array.isArray(data.resultList)) {
        const before = data.resultList.length;
        data.resultList = data.resultList.filter((item) => {
          const biz =
            item &&
            item.data &&
            item.data.item &&
            item.data.item.main &&
            item.data.item.main.exContent &&
            item.data.item.main.exContent.dislikeFeedback &&
            item.data.item.main.exContent.dislikeFeedback.clickParam &&
            item.data.item.main.exContent.dislikeFeedback.clickParam.args &&
            item.data.item.main.exContent.dislikeFeedback.clickParam.args.bizType;
          return biz !== "ad";
        });
        if (data.resultList.length !== before) {
          log(`search: removed ${before - data.resultList.length} ad result(s)`);
          modified = true;
        }
      }
      if ("resultPrefixBar" in data) {
        delete data.resultPrefixBar;
        modified = true;
      }
    }
  } else if (/\/gw\/mtop\.taobao\.idlemtopsearch\.search\.shade\//i.test(url)) {
    if (cfg.removeSearchShade && data && typeof data === "object") {
      if (Array.isArray(data.singleShadeWords) && data.singleShadeWords.length > 0) {
        data.singleShadeWords = [];
        modified = true;
      }
      if (Array.isArray(data.doubleShadeWords) && data.doubleShadeWords.length > 0) {
        data.doubleShadeWords = [];
        modified = true;
      }
      if ("multiWordsForMarquee" in data && data.multiWordsForMarquee !== "false") {
        data.multiWordsForMarquee = "false";
        modified = true;
      }
      if (modified) log("search.shade: cleared shade hotwords");
    }
  } else if (/\/gw\/mtop\.taobao\.idlemtopsearch\.search\.discover\//i.test(url)) {
    if (cfg.removeSearchShade && data && Array.isArray(data.resultList)) {
      const before = data.resultList.length;
      data.resultList = data.resultList.filter((x) => !x || x.type !== "MarketHotSpot");
      if (data.resultList.length !== before) {
        log(`search.discover: removed ${before - data.resultList.length} hotspot(s)`);
        modified = true;
      }
    }
  } else if (/\/gw\/mtop\.taobao\.idlemtopsearch\.item\.search\.activate\//i.test(url)) {
    if (cfg.removeSearchShade && data && Array.isArray(data.cardList)) {
      for (const card of data.cardList) {
        if (card && card.cardData && "hotwords" in card.cardData) {
          delete card.cardData.hotwords;
          modified = true;
        }
      }
      if (modified) log("search.activate: cleared hotwords");
    }
  }

  return modified ? $done({ body: JSON.stringify(obj) }) : $done({});
}

if (isResponse) {
  handleResponse();
} else {
  handleRequest();
}
