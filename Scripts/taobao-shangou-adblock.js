/**
 * Taobao Shangou (淘宝闪购 / 原饿了么) iOS AdBlock & UI Purification Script for Surge
 *
 * Targets (verified against live Taobao Shangou iOS v12.12.38 MTOP captures):
 *  0. AMDC & zstd transport handling (http-request):
 *     - Intercepts Eleme/Shangou-only `amdc/mobileDispatch` (`Host: amdc.m.ele.me`
 *       or `User-Agent: eleme/...`) to prevent raw-IP / 0-RTT / HTTP3 dispatch
 *       without touching Taobao, Damai, AMap, or Alipay.
 *     - Strips `zstd` & `Sec-Available-Dictionary` from MTOP `Accept-Encoding`.
 *  1. Splash Ads & Splash-linked Spotlight Homepage Banner (`removeSplash`):
 *     - `mtop.alsc.eleme.bootup.screen.data.get/1.0`: clears `data.data.fields = {}`,
 *       blocking BOTH cold-start trigger selection (`campaignId`) AND background
 *       ad preload (`items`, including spotlight homepage banners like 老乡鸡).
 *  2. Homepage Floating Widgets (`removeFloat`):
 *     - `mtop.alsc.eleme.miniapp.homepagev1/1.0`: clears `suspension_template.fields`,
 *       `home_float_redpacket_v1.fields`, and `bottomTabGuideV2.fields`.
 *  3. Annoying Component Animations (`removeAnimations`):
 *     - `mtop.alsc.eleme.miniapp.homepagev1/1.0`:
 *       * Trims `miniapp_xsd_super_subsidy_new` (超抢手 / 到店团购) card carousels
 *         to 1 static item per card so they stop auto-flipping.
 *       * Strips `promotionalAnimation` (APNG animations) & `kingKongTag` (floating
 *         promo tags) from `miniapp_xsd_kingkong_new` (`staticKingKong` / `dynamicKingKong`).
 *       * Clears `lottieFile` in `home_navigation_atmosphere`, empties
 *         `home_secondFloor_guide_template.fields` (二楼下拉引导), and clears
 *         `uiMaterial` animations on `wm_channel_tabbar_v2`.
 *     - `mtop.alsc.eleme.bottomtab/1.0`:
 *       * Replaces the Lottie JSON `tab2rdConfig.tabIcon` with its static PNG
 *         (`elderTabIconUnchecked` / `elderTabIconChecked`) and clears `fields.AICHAT`
 *         (`weakPromote` APNG tab-swap animation).
 *  4. Marketing Popups (`removePopup`):
 *     - `mtop.alsc.eleme.trigger.opportunity.query/1.0`: clears `events` & `opportunities`.
 *     - `mtop.alsc.eleme.trigger.respond.v2/1.0`: neutralizes popup trigger decisions.
 *     - `mtop.alsc.upp.tbet.send/1.0`: clears `APP_READY` coupon popup payloads.
 *     - `mtop.alsc.personal.queryminecenter/1.0`: clears `eat_personal_promotiona_popup.fields`.
 *  5. Optional Sponsored Shops in Feed (`removeFeedAds`, default false):
 *     - Filters out shop items marked `recommend.reason === "广告"` in
 *       `collection.homepagev1` and `homepagev1.meishi`.
 */

'use strict';

function parseArgs() {
  const result = {};
  if (typeof $argument === 'string' && $argument.length > 0) {
    for (const pair of $argument.split('&')) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      if (v === 'true') result[k] = true;
      else if (v === 'false') result[k] = false;
      else result[k] = v;
    }
  }
  return result;
}

const args = parseArgs();
const REMOVE_SPLASH = args.removeSplash !== false;
const REMOVE_FLOAT = args.removeFloat !== false;
const REMOVE_ANIMATIONS = args.removeAnimations !== false;
const REMOVE_POPUP = args.removePopup !== false;
const REMOVE_FEED_ADS = args.removeFeedAds === true;
const DEBUG = args.debug === true;

function log(msg) {
  if (DEBUG) console.log('[ShangouAdBlock] ' + msg);
}

function getHeaderCI(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return String(headers[k] || '');
  }
  return '';
}

function isShangouAmdcRequest(headers, body) {
  const host = getHeaderCI(headers, 'host');
  if (/amdc\.m\.ele\.me/i.test(host)) return true;
  const ua = getHeaderCI(headers, 'user-agent');
  if (/\beleme\b|eleme\//i.test(ua)) return true;
  if (typeof body === 'string' && (/appName=eleme/i.test(body) || /appkey=24894833/i.test(body))) {
    return true;
  }
  return false;
}

// ============================================================
// Mode 1: http-request (AMDC & MTOP zstd stripping)
// ============================================================
function stripZstdHeaders(headers) {
  let changed = false;
  for (const k of Object.keys(headers)) {
    const lk = k.toLowerCase();
    if (lk === 'accept-encoding') {
      const val = String(headers[k] || '');
      if (/zstd/i.test(val)) {
        headers[k] = 'gzip';
        changed = true;
      }
    } else if (lk === 'sec-available-dictionary') {
      delete headers[k];
      changed = true;
    }
  }
  return changed;
}

function handleRequest() {
  const url = ($request && $request.url) || '';
  const headers = Object.assign({}, ($request && $request.headers) || {});

  if (url.indexOf('/amdc/mobileDispatch') !== -1) {
    if (!isShangouAmdcRequest(headers, $request.body)) {
      $done({});
      return;
    }
    log('AMDC Shangou blocked -> 404 (' + url.slice(0, 60) + ')');
    $done({
      response: {
        status: 404,
        headers: { 'Content-Type': 'text/plain' },
        body: ''
      }
    });
    return;
  }

  if (stripZstdHeaders(headers)) {
    log('Stripped zstd Accept-Encoding on ' + url.slice(0, 90));
    $done({ headers: headers });
  } else {
    $done({});
  }
}

// ============================================================
// Mode 2: http-response
// ============================================================

function cleanBootupScreen(obj) {
  if (!REMOVE_SPLASH || !obj || !obj.data || !obj.data.data || typeof obj.data.data !== 'object') {
    return false;
  }
  const fields = obj.data.data.fields;
  if (!fields || typeof fields !== 'object' || Object.keys(fields).length === 0) {
    return false;
  }
  const prevKeys = Object.keys(fields).join(', ');
  obj.data.data.fields = {};
  log('bootup.screen.data.get: cleared splash & spotlight banner fields [' + prevKeys + ']');
  return true;
}

function cleanHomepageV1(obj) {
  if (!obj || !obj.data || !obj.data.data || typeof obj.data.data !== 'object') return false;
  const d = obj.data.data;
  let modified = false;

  // 1) Floating widgets (`suspension_template`, `home_float_redpacket_v1`, `bottomTabGuideV2`)
  if (REMOVE_FLOAT) {
    for (const key of ['suspension_template', 'home_float_redpacket_v1', 'bottomTabGuideV2']) {
      if (d[key] && d[key].fields && typeof d[key].fields === 'object' && Object.keys(d[key].fields).length > 0) {
        d[key].fields = {};
        modified = true;
        log('homepagev1: cleared ' + key + '.fields');
      }
    }
  }

  // 2) Component animations & distracting UI motion
  if (REMOVE_ANIMATIONS) {
    // 2a) 超抢手 / 到店团购 cards: keep only 1 item per card to stop auto-flipping carousel animation
    const ss = d.miniapp_xsd_super_subsidy_new && d.miniapp_xsd_super_subsidy_new.fields;
    if (ss && Array.isArray(ss.result)) {
      let trimmedCards = 0;
      for (const card of ss.result) {
        if (card && Array.isArray(card.result) && card.result.length > 1) {
          card.result = card.result.slice(0, 1);
          trimmedCards++;
        }
      }
      if (trimmedCards > 0) {
        modified = true;
        log('homepagev1: froze super_subsidy auto-flipping on ' + trimmedCards + ' cards');
      }
    }

    // 2b) KingKong icons: strip APNG `promotionalAnimation` and floating `kingKongTag` badges
    const kk = d.miniapp_xsd_kingkong_new && d.miniapp_xsd_kingkong_new.fields;
    if (kk && typeof kk === 'object') {
      let kkCleaned = 0;
      for (const listName of ['staticKingKong', 'dynamicKingKong']) {
        if (!Array.isArray(kk[listName])) continue;
        for (const item of kk[listName]) {
          if (!item || typeof item !== 'object') continue;
          if (item.promotionalAnimation) {
            delete item.promotionalAnimation;
            kkCleaned++;
          }
          if (item.kingKongTag) {
            delete item.kingKongTag;
            kkCleaned++;
          }
        }
      }
      if (kkCleaned > 0) {
        modified = true;
        log('homepagev1: stripped ' + kkCleaned + ' kingkong animations/tags');
      }
    }

    // 2c) Top navigation atmosphere Lottie animation
    const navAtmo = d.home_navigation_atmosphere && d.home_navigation_atmosphere.fields;
    if (navAtmo && navAtmo.lottieFile) {
      navAtmo.lottieFile = null;
      modified = true;
      log('homepagev1: cleared home_navigation_atmosphere.lottieFile');
    }

    // 2d) Second-floor pull-down guide animation ("上二楼，天天有免单")
    if (
      d.home_secondFloor_guide_template &&
      d.home_secondFloor_guide_template.fields &&
      Object.keys(d.home_secondFloor_guide_template.fields).length > 0
    ) {
      d.home_secondFloor_guide_template.fields = {};
      modified = true;
      log('homepagev1: cleared home_secondFloor_guide_template.fields');
    }

    // 2e) Channel tabbar dynamic uiMaterial animations
    const tabItems = d.wm_channel_tabbar_v2 && d.wm_channel_tabbar_v2.fields && d.wm_channel_tabbar_v2.fields.items;
    if (Array.isArray(tabItems)) {
      let tabCleaned = 0;
      for (const it of tabItems) {
        if (it && it.data && it.data.uiMaterial && Object.keys(it.data.uiMaterial).length > 0) {
          it.data.uiMaterial = {};
          tabCleaned++;
        }
      }
      if (tabCleaned > 0) {
        modified = true;
        log('homepagev1: cleared ' + tabCleaned + ' channel tabbar uiMaterial');
      }
    }
  }

  return modified;
}

function cleanBottomTab(obj) {
  if (!REMOVE_ANIMATIONS || !obj || !obj.data || !obj.data.fields || typeof obj.data.fields !== 'object') {
    return false;
  }
  const f = obj.data.fields;
  let modified = false;

  // Replace Lottie JSON / APNG tab icon with static PNG fallback
  if (f.tab2rdConfig && typeof f.tab2rdConfig === 'object') {
    const cfg = f.tab2rdConfig;
    const icon = String(cfg.tabIcon || '');
    if (/\.(json|lottie|apng|gif|svga|pag)(?:\?|$)/i.test(icon)) {
      if (cfg.elderTabIconUnchecked) {
        cfg.tabIcon = cfg.elderTabIconUnchecked;
        if (!cfg.tabIconSelect && cfg.elderTabIconChecked) {
          cfg.tabIconSelect = cfg.elderTabIconChecked;
        }
      } else {
        cfg.tabIcon = null;
      }
      modified = true;
      log('bottomtab: replaced animated tab2rdConfig.tabIcon with static PNG');
    }
  }

  // Clear weakPromote APNG icon-swap list (AICHAT)
  if (Array.isArray(f.AICHAT) && f.AICHAT.length > 0) {
    f.AICHAT = [];
    modified = true;
    log('bottomtab: cleared AICHAT APNG promotion swap');
  }

  return modified;
}

function cleanTriggerOpportunity(obj) {
  if (!REMOVE_POPUP || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const inner = (obj.data.data && typeof obj.data.data === 'object') ? obj.data.data : obj.data;
  let modified = false;

  if (inner.events && typeof inner.events === 'object' && Object.keys(inner.events).length > 0) {
    inner.events = {};
    modified = true;
  }
  if (Array.isArray(inner.opportunities) && inner.opportunities.length > 0) {
    inner.opportunities = [];
    modified = true;
  }

  if (modified) log('trigger.opportunity.query: cleared popup trigger rules');
  return modified;
}

function cleanTriggerRespond(obj) {
  if (!REMOVE_POPUP || !obj || !obj.data || typeof obj.data !== 'object') return false;
  if (obj.data.isSuccess === false) return false;

  obj.data = {
    code: '500',
    errorName: 'TRIGGER_DECISION_EMPTY',
    isSuccess: false,
    msg: '触点供给决策空'
  };
  log('trigger.respond.v2: neutralized active popup trigger decision');
  return true;
}

function cleanUppTbetSend(obj) {
  if (!REMOVE_POPUP || !obj || !obj.data || !obj.data.resultObj || typeof obj.data.resultObj !== 'object') {
    return false;
  }
  const r = obj.data.resultObj;
  let modified = false;

  if (Array.isArray(r.rightSendDTOS) && r.rightSendDTOS.length > 0) {
    r.rightSendDTOS = [];
    modified = true;
  }
  if (r.materialInfo && typeof r.materialInfo === 'object' && Object.keys(r.materialInfo).length > 0) {
    r.materialInfo = {};
    modified = true;
  }
  if (r.status && r.status !== 'NO_DECISION_ITEM') {
    r.status = 'NO_DECISION_ITEM';
    modified = true;
  }

  if (modified) log('upp.tbet.send: cleared APP_READY popup coupon send');
  return modified;
}

function cleanMineCenter(obj) {
  if (!REMOVE_POPUP || !obj || !obj.data || !obj.data.data || typeof obj.data.data !== 'object') {
    return false;
  }
  const d = obj.data.data;
  if (
    d.eat_personal_promotiona_popup &&
    d.eat_personal_promotiona_popup.fields &&
    Object.keys(d.eat_personal_promotiona_popup.fields).length > 0
  ) {
    d.eat_personal_promotiona_popup.fields = {};
    log('queryminecenter: cleared eat_personal_promotiona_popup.fields');
    return true;
  }
  return false;
}

function cleanShopFeedAds(obj, tag) {
  if (!REMOVE_FEED_ADS || !obj || !obj.data || !obj.data.data || typeof obj.data.data !== 'object') {
    return false;
  }
  const feed = obj.data.data.frontend_page_shop_list_recommend;
  if (!feed || !feed.fields || !Array.isArray(feed.fields.items)) return false;

  const before = feed.fields.items.length;
  feed.fields.items = feed.fields.items.filter(function (it) {
    const rest = it && it.fields && it.fields.restaurant;
    if (!rest) return true;
    const reason = rest.recommend && rest.recommend.reason;
    if (reason === '广告') return false;
    return true;
  });

  if (feed.fields.items.length !== before) {
    log(tag + ': removed ' + (before - feed.fields.items.length) + ' sponsored shop items');
    return true;
  }
  return false;
}

function handleResponse() {
  const url = ($request && $request.url) || '';
  const body = $response && $response.body;
  if (!body || typeof body !== 'string') {
    $done({});
    return;
  }

  let obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    log('JSON parse skipped for ' + url.slice(0, 80) + ': ' + e.message);
    $done({});
    return;
  }

  let modified = false;
  if (url.indexOf('mtop.alsc.eleme.bootup.screen.data.get') !== -1) {
    modified = cleanBootupScreen(obj);
  } else if (url.indexOf('mtop.alsc.eleme.miniapp.homepagev1.meishi') !== -1) {
    modified = cleanShopFeedAds(obj, 'homepagev1.meishi');
  } else if (url.indexOf('mtop.alsc.eleme.miniapp.collection.homepagev1') !== -1) {
    modified = cleanShopFeedAds(obj, 'collection.homepagev1');
  } else if (url.indexOf('mtop.alsc.eleme.miniapp.homepagev1') !== -1) {
    modified = cleanHomepageV1(obj);
  } else if (url.indexOf('mtop.alsc.eleme.bottomtab') !== -1) {
    modified = cleanBottomTab(obj);
  } else if (url.indexOf('mtop.alsc.eleme.trigger.opportunity.query') !== -1) {
    modified = cleanTriggerOpportunity(obj);
  } else if (url.indexOf('mtop.alsc.eleme.trigger.respond.v2') !== -1) {
    modified = cleanTriggerRespond(obj);
  } else if (url.indexOf('mtop.alsc.upp.tbet.send') !== -1) {
    modified = cleanUppTbetSend(obj);
  } else if (url.indexOf('mtop.alsc.personal.queryminecenter') !== -1) {
    modified = cleanMineCenter(obj);
  }

  if (modified) {
    $done({ body: JSON.stringify(obj) });
  } else {
    $done({});
  }
}

try {
  if (typeof $response === 'undefined') {
    handleRequest();
  } else {
    handleResponse();
  }
} catch (err) {
  log('Unhandled error: ' + err.message);
  $done({});
}
