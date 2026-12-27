/**
 * Taobao iOS AdBlock & UI Purification Script for Surge
 *
 * Targets (verified against live Taobao iOS v10.70.30 MTOP & AMDC captures):
 *  0. AMDC & zstd transport handling (http-request):
 *     - Intercepts Taobao-only `amdc/mobileDispatch` (domain + direct IP) to return
 *       clean `code: 1000` HTTPS-only clearance without touching AMap/Alipay/other apps.
 *     - Strips `zstd` / `Sec-Available-Dictionary` from MTOP `Accept-Encoding` so Surge
 *       receives standard gzip and automatically decompresses bodies for `http-response`.
 *  1. Splash Ads (`mtop.taobao.wireless.home.splash.awesome.get` & `topViewSplashSection`):
 *     - Empties `splash_home_base` sections & disables `topViewSplashSection` + `homePagePopDatas`.
 *  2. Homepage (`mtop.taobao.wireless.home.newface.awesome.newget` / `.get`):
 *     - Removes top icon grid (`icon_and_miniapp*` / `dojo_icons`: 阿里拍卖/淘工厂等整块图标区)
 *     - Removes 3-grid promo card (`recommend_gongge_*` / `gongge_facex`: 淘宝直播/百亿补贴/淘宝秒杀)
 *     - Removes campaign insert card (`*zhuhuichang*` / `activity_algo` / `campaign_insert_card`: 冬焕新等大促卡片)
 *     - Filters both `base` and `delta` sections so incremental refreshes never re-inject them.
 *  3. Bottom Tab「视频」彻底静音化:
 *     - `mtop.guge.guangguang.redpoint`: clears video cover icon, red dots, live badge, preloading.
 *     - `mtop.taobao.upp.service.gateway`: strips `tab2` bottomBar `alienEffect` & `commonMark`.
 *  4. My Taobao「猜你喜欢 / 社区广场」(`mtop.taobao.reborn.mclaren.stream`, SSE & JSON):
 *     - Removes `basementTip` from `data.hierarchy` and empties `hierarchyData.basementTip.fields.nativeBasementData`.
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
const REMOVE_HOME_ICONS = args.removeHomeIcons !== false;
const REMOVE_HOME_GONGGE = args.removeHomeGongge !== false;
const REMOVE_HOME_CAMPAIGN = args.removeHomeCampaign !== false;
const MUTE_VIDEO_TAB = args.muteVideoTab !== false;
const REMOVE_MY_BASEMENT = args.removeMyBasement !== false;
const REMOVE_MY_COUPON = args.removeMyCoupon !== false;
const REMOVE_MY_SKIN_BG = args.removeMySkinBg !== false;
const DEBUG = args.debug === true;

function log(msg) {
  if (DEBUG) console.log('[TaobaoAdBlock] ' + msg);
}

function getHeaderCI(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return String(headers[k] || '');
  }
  return '';
}

function isTaobaoAmdcRequest(headers, body) {
  const ua = getHeaderCI(headers, 'user-agent');
  if (/%E6%B7%98%E5%AE%9D|taobao/i.test(ua)) return true;
  if (typeof body === 'string' && /appName=Taobao/i.test(body)) return true;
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

  // 1) AMDC dispatch: block ONLY for Taobao UA (domain + direct IP) so Taobao never receives
  //    raw-IP / 0-RTT / HTTP3 / tunnel strategies (AMap / Alipay / other apps pass through untouched).
  if (url.indexOf('/amdc/mobileDispatch') !== -1) {
    if (!isTaobaoAmdcRequest(headers, $request.body)) {
      $done({});
      return;
    }
    log('AMDC Taobao blocked -> 404 (' + url.slice(0, 60) + ')');
    $done({
      response: {
        status: 404,
        headers: { 'Content-Type': 'text/plain' },
        body: ''
      }
    });
    return;
  }

  // 2) MTOP endpoints: strip zstd & dictionary header so Surge receives gzip & decodes cleanly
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

function neutralizeSplashContainer(containerObj) {
  if (!containerObj || typeof containerObj !== 'object') return false;
  let modified = false;

  for (const partKey of ['base', 'delta']) {
    const part = containerObj[partKey];
    if (!part || typeof part !== 'object') continue;

    if (part.topViewSplashSection && typeof part.topViewSplashSection === 'object') {
      const tv = part.topViewSplashSection;
      if (Array.isArray(tv.sections) && tv.sections.length > 0) {
        tv.sections = [];
        modified = true;
      }
      if (tv.ext && typeof tv.ext === 'object') {
        const flags = [
          'enableGeneralSplash',
          'updateMarketingSplash',
          'updateLauncherSplash',
          'updateHomeSplash',
          'updateCouponSplash'
        ];
        for (const f of flags) {
          if (tv.ext[f] && tv.ext[f] !== 'false') {
            tv.ext[f] = 'false';
            modified = true;
          }
        }
        if (tv.ext.globalLimitInSingleDay !== '0') {
          tv.ext.globalLimitInSingleDay = '0';
          modified = true;
        }
        if (tv.ext.advLimitInSingleDay !== '0') {
          tv.ext.advLimitInSingleDay = '0';
          modified = true;
        }
        if (tv.ext.splashBusinessPriority) {
          tv.ext.splashBusinessPriority = '';
          modified = true;
        }
      }
    }

    if (Array.isArray(part.homePagePopDatas) && part.homePagePopDatas.length > 0) {
      part.homePagePopDatas = [];
      modified = true;
    }
  }

  return modified;
}

function cleanSplash(obj) {
  if (!REMOVE_SPLASH || !obj || !obj.data || !obj.data.containers) return false;
  let modified = false;
  const containers = obj.data.containers;

  for (const ck of Object.keys(containers)) {
    const c = containers[ck];
    if (neutralizeSplashContainer(c)) modified = true;
    if (ck.indexOf('splash') !== -1 && c) {
      if (c.base && Array.isArray(c.base.sections) && c.base.sections.length > 0) {
        c.base.sections = [];
        modified = true;
      }
      if (c.delta && Array.isArray(c.delta.sections) && c.delta.sections.length > 0) {
        c.delta.sections = [];
        modified = true;
      }
    }
  }

  if (modified) log('splash: cleared splash containers & topViewSplashSection');
  return modified;
}

function shouldDropHomeSection(sec) {
  if (!sec || typeof sec !== 'object') return false;
  const code = String(sec.sectionBizCode || '');
  const tpl = String((sec.template && sec.template.name) || '');
  const cardType = String((sec.ext && sec.ext.sectionCardType) || '');

  // 1) Top icon grid (阿里拍卖 / 淘工厂 / 聚划算 等)
  if (REMOVE_HOME_ICONS) {
    if (code.indexOf('icon_and_miniapp') === 0 || tpl.indexOf('dojo_icons') !== -1) {
      return true;
    }
  }

  // 2) 3-grid promo card (淘宝直播 / 百亿补贴 / 淘宝秒杀)
  if (REMOVE_HOME_GONGGE) {
    if (code.indexOf('recommend_gongge_') === 0 || tpl.indexOf('gongge_facex') !== -1) {
      return true;
    }
  }

  // 3) Campaign insert card (冬焕新 / 大促主会场卡片)
  if (REMOVE_HOME_CAMPAIGN) {
    if (
      code.indexOf('zhuhuichang') !== -1 ||
      cardType === 'activity_algo' ||
      tpl.indexOf('campaign_insert_card') !== -1
    ) {
      return true;
    }
  }

  return false;
}

function cleanHome(obj) {
  if (!obj || !obj.data || !obj.data.containers) return false;
  let modified = false;
  const containers = obj.data.containers;

  for (const ck of Object.keys(containers)) {
    const c = containers[ck];
    if (!c || typeof c !== 'object') continue;

    if (REMOVE_SPLASH && neutralizeSplashContainer(c)) {
      modified = true;
    }

    if (ck === 'recommend_my_taobao' && REMOVE_MY_BASEMENT) {
      for (const pk of ['base', 'delta']) {
        if (c[pk] && Array.isArray(c[pk].sections) && c[pk].sections.length > 0) {
          c[pk].sections = [];
          modified = true;
        }
      }
      continue;
    }

    if (ck !== 'newface_home_sub') continue;

    for (const pk of ['base', 'delta']) {
      const part = c[pk];
      if (!part || typeof part !== 'object') continue;

      for (const listKey of ['sections', 'insertSections']) {
        if (!Array.isArray(part[listKey])) continue;
        const before = part[listKey].length;
        const removed = [];
        part[listKey] = part[listKey].filter(function (sec) {
          if (shouldDropHomeSection(sec)) {
            removed.push(sec.sectionBizCode || (sec.template && sec.template.name) || 'unknown');
            return false;
          }
          return true;
        });
        if (part[listKey].length !== before) {
          modified = true;
          log('home[' + pk + '.' + listKey + ']: removed ' + removed.join(', '));
        }
      }
    }
  }

  return modified;
}

function cleanVideoRedpoint(obj) {
  if (!MUTE_VIDEO_TAB || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;

  d.displayVideoIcon = 'false';
  d.live = false;
  d.picUrl = '';
  d.contentMode = '';
  d.picMode = '';
  d.iconStreams = [];
  d.topRight = {};
  d.topTabConfigs = [];
  d.admissibleTriggers = [];
  d.preloadingDTO = {};
  d.lightDuration = '0';
  d.linkSwitch = 'false';
  d.round = false;
  if (d.iconStreamReceiver) d.iconStreamReceiver = {};

  log('guangguang.redpoint: muted bottom video tab redpoint & cover icon');
  return true;
}

function cleanUppGateway(obj) {
  if (!MUTE_VIDEO_TAB || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  if (typeof d.globalControlPolicies === 'string' && d.globalControlPolicies.length > 0) {
    try {
      const policies = JSON.parse(d.globalControlPolicies);
      if (Array.isArray(policies)) {
        const before = policies.length;
        const filtered = policies.filter(function (p) {
          if (!p || typeof p !== 'object') return true;
          return !(p.bizCode === 'tab2' && p.block === 'bottomBar');
        });
        if (filtered.length !== before) {
          d.globalControlPolicies = JSON.stringify(filtered);
          modified = true;
          log('upp.service.gateway: removed ' + (before - filtered.length) + ' tab2 bottomBar policies');
        }
      }
    } catch (e) {
      log('upp.service.gateway parse err: ' + e.message);
    }
  }

  if (d.globalControl && Array.isArray(d.globalControl.clientCheckBizCodeList)) {
    const before = d.globalControl.clientCheckBizCodeList.length;
    d.globalControl.clientCheckBizCodeList = d.globalControl.clientCheckBizCodeList.filter(function (code) {
      return code !== 'tab2';
    });
    if (d.globalControl.clientCheckBizCodeList.length !== before) {
      modified = true;
    }
  }

  return modified;
}

function cleanMyTaobaoPayload(obj) {
  if (!obj || !obj.data || typeof obj.data !== 'object') return false;
  if (!REMOVE_MY_BASEMENT && !REMOVE_MY_COUPON && !REMOVE_MY_SKIN_BG) return false;
  const d = obj.data;
  let modified = false;

  const dropModules = {};
  if (REMOVE_MY_BASEMENT) dropModules.basementTip = true;
  if (REMOVE_MY_COUPON) dropModules.couponCardModule = true;

  // Event 1: hierarchy layout list
  if (Array.isArray(d.hierarchy) && Object.keys(dropModules).length > 0) {
    const before = d.hierarchy.length;
    const nextHierarchy = [];
    for (const group of d.hierarchy) {
      if (Array.isArray(group)) {
        const kept = group.filter(function (item) {
          return !(item && dropModules[item.moduleName]);
        });
        if (kept.length !== group.length) modified = true;
        if (kept.length > 0) nextHierarchy.push(kept);
      } else if (group && dropModules[group.moduleName]) {
        modified = true;
      } else {
        nextHierarchy.push(group);
      }
    }
    if (modified || nextHierarchy.length !== before) {
      d.hierarchy = nextHierarchy;
      modified = true;
    }
  }

  // Event 1: remove top gradient skin background to prevent color cliff in dark mode
  if (REMOVE_MY_SKIN_BG && d.global && typeof d.global === 'object') {
    if (d.global.customSkin && typeof d.global.customSkin === 'object') {
      d.global.customSkin.skinPic = '';
      d.global.customSkin.skinPicForiPhoneX = '';
      d.global.customSkin.actionBarBackgroundImage = '';
      d.global.customSkin.actionBarBackgroundImageForiPhoneX = '';
      d.global.customSkin.actionBarBackgroundColor = '';
      modified = true;
    }
    if (d.global.skinConfig && typeof d.global.skinConfig === 'object') {
      d.global.skinConfig.bgHeight = '0';
      modified = true;
    }
  }

  // Event 2: hierarchyData.basementTip (猜你喜欢 / 社区广场 & tabStyle 渐变色)
  if (d.hierarchyData && d.hierarchyData.basementTip) {
    const bt = d.hierarchyData.basementTip;
    if (REMOVE_MY_BASEMENT) {
      if (bt.fields && bt.fields.nativeBasementData) {
        bt.fields.nativeBasementData.showTab = 'false';
        bt.fields.nativeBasementData.dataList = [];
        modified = true;
      }
      if (bt.fields && bt.fields.basementTip) {
        bt.fields.basementTip = {};
        modified = true;
      }
    }
    if (REMOVE_MY_SKIN_BG && bt.fields && bt.fields.nativeBasementData && bt.fields.nativeBasementData.tabStyle) {
      const ts = bt.fields.nativeBasementData.tabStyle;
      ts.bgGradientColorStartDark = ts.bgColorDark || '#0e1119';
      ts.bgGradientColorEndDark = ts.bgColorDark || '#0e1119';
      ts.rootBgColorDark = ts.bgColorDark || '#0e1119';
      ts.bgGradientColorStart = ts.rootBgColor || '#F3F6F8';
      ts.bgGradientColorEnd = ts.rootBgColor || '#F3F6F8';
      modified = true;
    }
  }

  // Event 5: hierarchyData.couponCardModule (领券中心)
  if (REMOVE_MY_COUPON && d.hierarchyData && d.hierarchyData.couponCardModule) {
    delete d.hierarchyData.couponCardModule;
    modified = true;
  }

  if (d.pagebackContext && Array.isArray(d.pagebackContext.components) && Object.keys(dropModules).length > 0) {
    const before = d.pagebackContext.components.length;
    d.pagebackContext.components = d.pagebackContext.components.filter(function (c) {
      return !dropModules[c];
    });
    if (d.pagebackContext.components.length !== before) modified = true;
  }

  return modified;
}

function cleanMyTaobaoStream(rawBody) {
  if ((!REMOVE_MY_BASEMENT && !REMOVE_MY_COUPON && !REMOVE_MY_SKIN_BG) || !rawBody) return null;
  const trimmed = rawBody.trim();

  // Plain JSON fallback
  if (trimmed.charAt(0) === '{') {
    try {
      const obj = JSON.parse(trimmed);
      if (cleanMyTaobaoPayload(obj)) {
        log('mclaren.stream (JSON): removed basementTip');
        return JSON.stringify(obj);
      }
    } catch (e) {
      log('mclaren.stream JSON err: ' + e.message);
    }
    return null;
  }

  // SSE (text/event-stream): process every `data: {...}` line cleanly
  let modified = false;
  const lines = rawBody.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hasCR = line.endsWith('\r');
    const cleanLine = hasCR ? line.slice(0, -1) : line;
    if (cleanLine.indexOf('data:') !== 0) continue;

    const rest = cleanLine.slice(5);
    const leadingSpaces = rest.match(/^\s*/)[0];
    const jsonStr = rest.slice(leadingSpaces.length);
    if (!jsonStr || jsonStr.charAt(0) !== '{') continue;

    try {
      const obj = JSON.parse(jsonStr);
      if (cleanMyTaobaoPayload(obj)) {
        lines[i] = 'data:' + leadingSpaces + JSON.stringify(obj) + (hasCR ? '\r' : '');
        modified = true;
      }
    } catch (e) {
      log('mclaren.stream SSE chunk err: ' + e.message);
    }
  }

  if (modified) {
    log('mclaren.stream (SSE): removed basementTip (猜你喜欢 / 社区广场)');
    return lines.join('\n');
  }
  return null;
}

function handleResponse() {
  const url = ($request && $request.url) || '';
  const body = $response && $response.body;
  if (!body || typeof body !== 'string') {
    $done({});
    return;
  }

  // SSE / JSON endpoint for My Taobao
  if (url.indexOf('mtop.taobao.reborn.mclaren') !== -1) {
    const nextBody = cleanMyTaobaoStream(body);
    if (nextBody !== null) {
      $done({ body: nextBody });
    } else {
      $done({});
    }
    return;
  }

  // Standard MTOP JSON endpoints
  let obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    log('JSON parse skipped for ' + url.slice(0, 80) + ': ' + e.message);
    $done({});
    return;
  }

  let modified = false;
  if (url.indexOf('mtop.taobao.wireless.home.splash.awesome.get') !== -1) {
    modified = cleanSplash(obj);
  } else if (
    url.indexOf('mtop.taobao.wireless.home.newface.awesome.newget') !== -1 ||
    url.indexOf('mtop.taobao.wireless.home.newface.awesome.get') !== -1
  ) {
    modified = cleanHome(obj);
  } else if (url.indexOf('mtop.guge.guangguang.redpoint') !== -1) {
    modified = cleanVideoRedpoint(obj);
  } else if (url.indexOf('mtop.taobao.upp.service.gateway') !== -1) {
    modified = cleanUppGateway(obj);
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
