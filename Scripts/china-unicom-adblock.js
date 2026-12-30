/**
 * China Unicom (中国联通) iOS AdBlock & UI Purification Script for Surge
 *
 * Targets (verified against live China Unicom iOS v13.0300 captures on m.client.10010.com):
 *  1. Splash Ads (`removeSplash`):
 *     - `/mobileService/customer/getclientconfig.htm`: sets `adMaxTime="0"`,
 *       `startMaxTime="0"`, `tencentAdvertFlag="00"`, `homePopUpUrl=""` inside `DTO`.
 *     - `/clientIndex/api/v1/index/queryIndexCfig/`: sets `kaiPingShowFlag="0"`.
 *     - `/getDataFromService?...methodType=topAdGet`: clears `data = []`.
 *  2. Popups (`removePopup`):
 *     - `/mobileService/activity/homePopUpActivityNew.htm`: returns empty popup payload.
 *     - `/clientIndex/v1/api/queryPushMessage`: clears `data.respBody.announcementData`.
 *     - `/mobileserviceNine/api/v1/homeService/getCustomerManagerWindow`: clears `data`.
 *  3. Top-Right Flashing Icons on Home & My Page (`removeTopFlashIcon`):
 *     - `/mobileserviceNine/api/v1/index/queryCfig` (shared by Home & My Page):
 *       clears `signImg`, `signedImg`, `signUrl`, `pageListItem`, and disables `wifiVo` flags.
 *     - `/clientIndex/api/v1/index/queryIndexCfig/`: clears `signImg`, `signedImg`,
 *       `signUrl`, `signDiffImg`.
 *     - `/clientIndex/v1/api/navHome`: removes `.gif` animated icons in `homeTopMenuItems`.
 *  4. Floating Widget「AI客服 / 通通」(`removeFloat`):
 *     - `/clientIndex/homefusion/fuInter`: clears `HomeFusion.fuchuangAdv_A8.advCntList = []`.
 *  5. Homepage Top Background Promo Banner (`removeHomeHeaderAd`):
 *     - `/clientIndex/homefusion/fuInter`: clears `HomeFusion.backGroundQuery.result = []`
 *       (removes「您的套餐待升级」giant header promo banner).
 *  6. Homepage & My Page Promo Cards (`removeHomePromo`):
 *     - `/clientIndex/v1/api/serviceReminder`: clears `data = {}` (服务提醒跑马灯).
 *     - `/clientIndex/v1/api/query517Active`: disables `homeShowFlag` / `myShowFlag` /
 *       `searchShowFlag` and empties `central` & `top` (年终大促 · 套餐试用送话费).
 *     - `/clientIndex/homefusion/fuInter`: clears `HomeFusion.bottomLabel.bottomMallKey.bottomPicInfoVo`
 *       (removes「送话费」red-envelope promo override on bottom tab).
 *     - `/clientMyPage/v1/api/copywritingAdvertisement`: clears `data = null`.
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
const REMOVE_POPUP = args.removePopup !== false;
const REMOVE_FLOAT = args.removeFloat !== false;
const REMOVE_TOP_FLASH_ICON = args.removeTopFlashIcon !== false;
const REMOVE_HOME_HEADER_AD = args.removeHomeHeaderAd !== false;
const REMOVE_HOME_PROMO = args.removeHomePromo !== false;
const DEBUG = args.debug === true;

function log(msg) {
  if (DEBUG) console.log('[ChinaUnicomAdBlock] ' + msg);
}

function cleanClientConfig(obj) {
  if ((!REMOVE_SPLASH && !REMOVE_POPUP) || !obj || typeof obj.DTO !== 'string') return false;
  let dto;
  try {
    dto = JSON.parse(obj.DTO);
  } catch (e) {
    log('getclientconfig DTO parse err: ' + e.message);
    return false;
  }

  let modified = false;
  if (REMOVE_SPLASH) {
    if (dto.adMaxTime !== '0') { dto.adMaxTime = '0'; modified = true; }
    if (dto.startMaxTime !== '0') { dto.startMaxTime = '0'; modified = true; }
    if (dto.tencentAdvertFlag && dto.tencentAdvertFlag !== '00') {
      dto.tencentAdvertFlag = '00';
      modified = true;
    }
    if (dto.advertisingSpaceShow !== '0') { dto.advertisingSpaceShow = '0'; modified = true; }
  }
  if (REMOVE_POPUP) {
    if (dto.homePopUpUrl) { dto.homePopUpUrl = ''; modified = true; }
    if (dto.adr_show_up_dialog && dto.adr_show_up_dialog !== '0') {
      dto.adr_show_up_dialog = '0';
      modified = true;
    }
  }

  if (modified) {
    obj.DTO = JSON.stringify(dto);
    log('getclientconfig: neutralized splash/popup config in DTO');
  }
  return modified;
}

function cleanTopAdGet(obj) {
  if (!REMOVE_SPLASH || !obj || !Array.isArray(obj.data) || obj.data.length === 0) return false;
  log('topAdGet: cleared ' + obj.data.length + ' ad item(s)');
  obj.data = [];
  return true;
}

function cleanHomePopUp(obj) {
  if (!REMOVE_POPUP || !obj || typeof obj !== 'object') return false;
  if (obj.status === '9999' && obj.data === null) return false;
  obj.status = '9999';
  obj.msg = '弹窗返回空';
  obj.data = null;
  log('homePopUpActivityNew: neutralized homepage popup');
  return true;
}

function cleanQueryPushMessage(obj) {
  if (!REMOVE_POPUP || !obj || !obj.data || !obj.data.respBody) return false;
  const rb = obj.data.respBody;
  if (Array.isArray(rb.announcementData) && rb.announcementData.length > 0) {
    log('queryPushMessage: cleared ' + rb.announcementData.length + ' announcement(s)');
    rb.announcementData = [];
    return true;
  }
  return false;
}

function cleanCustomerManagerWindow(obj) {
  if ((!REMOVE_POPUP && !REMOVE_FLOAT) || !obj || typeof obj !== 'object') return false;
  if (!obj.data || (typeof obj.data === 'object' && Object.keys(obj.data).length === 0)) {
    return false;
  }
  obj.data = null;
  log('getCustomerManagerWindow: cleared floating customer manager window');
  return true;
}

function cleanQueryCfigNine(obj) {
  if (!REMOVE_TOP_FLASH_ICON || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  for (const k of ['signImg', 'signedImg', 'signUrl']) {
    if (d[k]) {
      d[k] = '';
      modified = true;
    }
  }
  if (d.pageListItem) {
    d.pageListItem = null;
    modified = true;
  }
  if (d.wifiVo && typeof d.wifiVo === 'object') {
    if (d.wifiVo.indexOpenFlag) { d.wifiVo.indexOpenFlag = false; modified = true; }
    if (d.wifiVo.mineOpenFlag) { d.wifiVo.mineOpenFlag = false; modified = true; }
  }

  if (modified) log('mobileserviceNine/queryCfig: cleared top-right flashing icon (Home & My Page)');
  return modified;
}

function cleanQueryIndexCfig(obj) {
  if (!obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  if (REMOVE_SPLASH && d.kaiPingShowFlag && d.kaiPingShowFlag !== '0') {
    d.kaiPingShowFlag = '0';
    modified = true;
    log('queryIndexCfig: disabled kaiPingShowFlag');
  }

  if (REMOVE_TOP_FLASH_ICON) {
    let iconCleared = false;
    for (const k of ['signImg', 'signedImg', 'signUrl', 'signDiffImg']) {
      if (d[k]) {
        d[k] = '';
        iconCleared = true;
        modified = true;
      }
    }
    if (iconCleared) log('queryIndexCfig: cleared signImg / signedImg / signUrl');
  }

  if (REMOVE_HOME_PROMO) {
    if (d.indexHeadTab && d.indexHeadTab.img) {
      d.indexHeadTab.img = '';
      modified = true;
      log('queryIndexCfig: cleared indexHeadTab promo badge img');
    }
    if (d.badgeText) {
      d.badgeText = '';
      modified = true;
    }
  }

  return modified;
}

function cleanNavHome(obj) {
  if (!REMOVE_TOP_FLASH_ICON || !obj || !obj.datas || !Array.isArray(obj.datas.homeTopMenuItems)) {
    return false;
  }
  let modified = false;
  for (const item of obj.datas.homeTopMenuItems) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.indexIcon === 'string' && /\.gif(?:\?|$)/i.test(item.indexIcon)) {
      item.indexIcon = '';
      modified = true;
    }
    if (typeof item.mineIcon === 'string' && /\.gif(?:\?|$)/i.test(item.mineIcon)) {
      item.mineIcon = '';
      modified = true;
    }
  }
  if (modified) log('navHome: stripped animated GIF icon(s) from homeTopMenuItems');
  return modified;
}

function cleanFuInter(obj) {
  if (!obj || typeof obj !== 'object') return false;
  let modified = false;

  // 1) Floating AI客服/通通 widget (`HomeFusion.fuchuangAdv_A8`)
  if (REMOVE_FLOAT) {
    const fc = obj['HomeFusion.fuchuangAdv_A8'];
    if (fc && Array.isArray(fc.advCntList) && fc.advCntList.length > 0) {
      fc.advCntList = [];
      modified = true;
      log('fuInter: removed HomeFusion.fuchuangAdv_A8 floating widget');
    }
    // Defensive: clear any other fuchuangAdv_* keys if present
    for (const k of Object.keys(obj)) {
      if (k.indexOf('HomeFusion.fuchuangAdv') === 0 && obj[k] && Array.isArray(obj[k].advCntList) && obj[k].advCntList.length > 0) {
        obj[k].advCntList = [];
        modified = true;
        log('fuInter: removed ' + k);
      }
    }
  }

  // 2) Top giant background promo banner (「您的套餐待升级」)
  if (REMOVE_HOME_HEADER_AD) {
    const bg = obj['HomeFusion.backGroundQuery'];
    if (bg && Array.isArray(bg.result) && bg.result.length > 0) {
      bg.result = [];
      modified = true;
      log('fuInter: cleared HomeFusion.backGroundQuery header promo banner');
    }
  }

  // 3) Bottom middle tab「送话费」promo icon override (`HomeFusion.bottomLabel.bottomMallKey`)
  if (REMOVE_HOME_PROMO) {
    const bl = obj['HomeFusion.bottomLabel'];
    if (bl && bl.bottomMallKey && Array.isArray(bl.bottomMallKey.bottomPicInfoVo) && bl.bottomMallKey.bottomPicInfoVo.length > 0) {
      bl.bottomMallKey.bottomPicInfoVo = [];
      modified = true;
      log('fuInter: cleared bottomMallKey promo tab icon');
    }
  }

  return modified;
}

function cleanServiceReminder(obj) {
  if (!REMOVE_HOME_PROMO || !obj || typeof obj !== 'object') return false;
  if (obj.code === '9999' && obj.data === null) return false;
  obj.code = '9999';
  obj.data = null;
  obj.desc = '';
  log('serviceReminder: disabled service reminder promo bar (code=9999, data=null)');
  return true;
}

function cleanQuery517Active(obj) {
  if (!REMOVE_HOME_PROMO || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  for (const flag of ['homeShowFlag', 'myShowFlag', 'searchShowFlag', 'carouselFlag']) {
    if (d[flag]) {
      d[flag] = false;
      modified = true;
    }
  }
  if (Array.isArray(d.central) && d.central.length > 0) {
    d.central = [];
    modified = true;
  }
  if (Array.isArray(d.top) && d.top.length > 0) {
    d.top = [];
    modified = true;
  }

  if (modified) log('query517Active: removed promo trial card');
  return modified;
}

function cleanCopywritingAd(obj) {
  if (!REMOVE_HOME_PROMO || !obj || typeof obj !== 'object') return false;
  if (!obj.data || (typeof obj.data === 'object' && Object.keys(obj.data).length === 0)) {
    return false;
  }
  obj.data = null;
  log('copywritingAdvertisement: cleared My Page copywriting ad');
  return true;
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
  if (url.indexOf('/mobileService/customer/getclientconfig.htm') !== -1) {
    modified = cleanClientConfig(obj);
  } else if (url.indexOf('methodType=topAdGet') !== -1) {
    modified = cleanTopAdGet(obj);
  } else if (url.indexOf('/mobileService/activity/homePopUpActivityNew.htm') !== -1) {
    modified = cleanHomePopUp(obj);
  } else if (url.indexOf('/clientIndex/v1/api/queryPushMessage') !== -1) {
    modified = cleanQueryPushMessage(obj);
  } else if (url.indexOf('/mobileserviceNine/api/v1/homeService/getCustomerManagerWindow') !== -1) {
    modified = cleanCustomerManagerWindow(obj);
  } else if (url.indexOf('/mobileserviceNine/api/v1/index/queryCfig') !== -1) {
    modified = cleanQueryCfigNine(obj);
  } else if (url.indexOf('/clientIndex/api/v1/index/queryIndexCfig/') !== -1) {
    modified = cleanQueryIndexCfig(obj);
  } else if (url.indexOf('/clientIndex/v1/api/navHome') !== -1) {
    modified = cleanNavHome(obj);
  } else if (url.indexOf('/clientIndex/homefusion/fuInter') !== -1) {
    modified = cleanFuInter(obj);
  } else if (url.indexOf('/clientIndex/v1/api/serviceReminder') !== -1) {
    modified = cleanServiceReminder(obj);
  } else if (url.indexOf('/clientIndex/v1/api/query517Active') !== -1) {
    modified = cleanQuery517Active(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/copywritingAdvertisement') !== -1) {
    modified = cleanCopywritingAd(obj);
  }

  if (modified) {
    $done({ body: JSON.stringify(obj) });
  } else {
    $done({});
  }
}

try {
  handleResponse();
} catch (err) {
  log('Unhandled error: ' + err.message);
  $done({});
}
