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
 *  6. Homepage Promo Cards & Sidebar Tab Icon (`removeHomePromo`):
 *     - `/clientIndex/v1/api/serviceReminder`: clears `data = {}` (服务提醒跑马灯).
 *     - `/clientIndex/v1/api/query517Active`: disables `homeShowFlag` / `myShowFlag` /
 *       `searchShowFlag` and empties `central` & `top` (年终大促 · 套餐试用送话费).
 *     - `/clientIndex/homefusion/fuInter`: clears `HomeFusion.bottomLabel.bottomMallKey.bottomPicInfoVo`
 *       (removes「送话费」red-envelope promo override on bottom/side tab).
 *  7. My Page Promo Cards (`removeMyPromo`):
 *     - `/clientMyPage/v1/api/getMyUnicomDate`: removes「加二宽」promo tag next to member level.
 *     - `/clientMyPage/v1/api/newUserInfo`: removes right GIF「不换号 升套餐 / 赠1年会员」(`cardDatas`)
 *       and bottom-left「限时赠1年视频会员 / 一键升级」banner (`myPackagePackageZone`), preserving
 *       package / broadband / sub-card / contract info.
 *     - `/clientMyPage/v1/api/aggregateFloorConfig`: removes「二宽>」(`aggregateFloorMore`) and
 *       promo-hijacked items (`爆款套餐` / `省钱套餐` when carrying `queryGeneralResp`).
 *     - `/clientMyPage/v1/api/getDeviceInfo`: removes「我的设备」phone-selling card (`data = null`).
 *     - `/clientMyPage/v1/api/precisionKeyAndActivity`: clears「领权益 / 领20元 / 套餐升级 / 套餐变更 / 100GB」grid (`goods = []`).
 *     - `/clientMyPage/v1/api/myRecommend`: disables「苹果新品 / 积分商城」recommendations.
 *     - `/clientMyPage/v1/api/myPoints` & `/clientMyPage/v1/api/myColorfulRingtone`: hides animated GIF promo cards.
 *     - `/clientMyPage/v1/api/copywritingAdvertisement`: clears `data = null`.
 *  8. Red Dots & Unread Activity Badges (`removeRedDot`):
 *     - `/mobileService/activity/getClientNoticeProIds.htm`: clears `data.ids = []`, `data.count = 0`
 *       (removes sidebar「我的」tab activity red dot).
 *     - Disables `redDotSwitch` / `cornerMarkData` in `aggregateFloorConfig`, `showRedDotFlag` in
 *       `getDeviceInfo`, and `myPointsRedShowFlag` in `myPoints`.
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
const REMOVE_MY_PROMO = args.removeMyPromo !== false;
const REMOVE_RED_DOT = args.removeRedDot !== false;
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

function cleanNoticeProIds(obj) {
  if (!REMOVE_RED_DOT || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  const hasIds = Array.isArray(d.ids) && d.ids.length > 0;
  const hasCount = typeof d.count === 'number' && d.count > 0;
  if (!hasIds && !hasCount) return false;
  log('getClientNoticeProIds: cleared ' + (d.count || (d.ids && d.ids.length) || 0) + ' activity notice badge(s)');
  d.ids = [];
  d.count = 0;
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

  if (REMOVE_MY_PROMO && d.myDeviceSwitchFlag && d.myDeviceSwitchFlag !== '0') {
    d.myDeviceSwitchFlag = '0';
    modified = true;
    log('queryIndexCfig: disabled myDeviceSwitchFlag');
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
    for (const k of Object.keys(obj)) {
      if (
        k.indexOf('HomeFusion.fuchuangAdv') === 0 &&
        obj[k] &&
        Array.isArray(obj[k].advCntList) &&
        obj[k].advCntList.length > 0
      ) {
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

  // 3) Bottom/side tab「送话费」promo icon override (`HomeFusion.bottomLabel.bottomMallKey`)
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
  if (!REMOVE_HOME_PROMO || !obj || !obj.data || typeof obj.data !== 'object') return false;
  if (Object.keys(obj.data).length === 0) return false;
  obj.data = {};
  log('serviceReminder: cleared service reminder promo marquee');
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

// ============================================================
// My Page (我的页面) cleaners
// ============================================================

function cleanMyUnicomDate(obj) {
  if (!REMOVE_MY_PROMO || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;
  for (const k of ['tagTitle', 'tagLinkUrl', 'tagMaterialId', 'tagQkActId']) {
    if (d[k]) {
      d[k] = '';
      modified = true;
    }
  }
  if (modified) log('getMyUnicomDate: removed promo tag (e.g. 加二宽)');
  return modified;
}

function cleanMyNewUserInfo(obj) {
  if (!REMOVE_MY_PROMO || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  // Right vertical GIF card (不换号 升套餐 / 赠1年会员):
  // Return an explicit unsuccessful stub rather than [] so the client overwrites any disk-cached card
  if (Array.isArray(d.cardDatas) && d.cardDatas.length > 0) {
    d.cardDatas = [
      {
        cardDataIsSuccess: false,
        cardFloorBackgroundImgSrc: '',
        cardFloorButtonUrl: '',
        cardFloorType: ''
      }
    ];
    modified = true;
    log('newUserInfo: disabled cardDatas (不换号升套餐/赠1年会员)');
  }
  if (Array.isArray(d.weiXiBuriedPointVOs) && d.weiXiBuriedPointVOs.length > 0) {
    d.weiXiBuriedPointVOs = [];
    modified = true;
  }

  // Bottom-left horizontal banner (限时赠1年视频会员 / 一键升级):
  // Return empty-string fields rather than null so the client overwrites cached banner instead of falling back
  if (d.myPackagePackageZone && typeof d.myPackagePackageZone === 'object') {
    d.myPackagePackageZone = {
      imgSrc: '',
      linkUrl: '',
      templateType: '',
      productPropertyList: []
    };
    modified = true;
    log('newUserInfo: cleared myPackagePackageZone (限时赠1年视频会员)');
  }
  if (d.myPackagePackageZoneBuriedPointVO && typeof d.myPackagePackageZoneBuriedPointVO === 'object') {
    d.myPackagePackageZoneBuriedPointVO = {};
    modified = true;
  }

  return modified;
}

function cleanMyAggregateFloorConfig(obj) {
  if ((!REMOVE_MY_PROMO && !REMOVE_RED_DOT) || !obj || !obj.data || typeof obj.data !== 'object') {
    return false;
  }
  const d = obj.data;
  let modified = false;

  if (REMOVE_MY_PROMO && d.aggregateFloorMore && typeof d.aggregateFloorMore === 'object') {
    if (d.aggregateFloorMore.title || d.aggregateFloorMore.titleUrl) {
      d.aggregateFloorMore = { title: '', titleUrl: '' };
      modified = true;
      log('aggregateFloorConfig: cleared aggregateFloorMore (二宽>)');
    }
  }

  const slots = ['couponCollectionCenter', 'myPacks', 'myOrder', 'browsingHistory', 'shoppingCart'];
  for (const key of slots) {
    const slot = d[key];
    if (!slot || typeof slot !== 'object') continue;

    if (REMOVE_RED_DOT) {
      if (slot.redDotSwitch) {
        slot.redDotSwitch = false;
        modified = true;
      }
      if (slot.cornerMarkData && Object.keys(slot.cornerMarkData).length > 0) {
        slot.cornerMarkData = {};
        modified = true;
      }
    }

    // Hide slots hijacked into promo ads (爆款套餐 / 省钱套餐) while keeping 领券中心/我的礼包/我的订单
    if (REMOVE_MY_PROMO && (key === 'browsingHistory' || key === 'shoppingCart') && slot.queryGeneralResp) {
      if (slot.configFlag !== false) {
        slot.configFlag = false;
        modified = true;
        log('aggregateFloorConfig: disabled promo-hijacked slot ' + key + ' (' + (slot.iconName || '') + ')');
      }
    }
  }

  return modified;
}

function cleanMyDeviceInfo(obj) {
  if (!obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  if (REMOVE_MY_PROMO) {
    if (d.showType !== '0') { d.showType = '0'; modified = true; }
    if (d.leftData && typeof d.leftData === 'object' && d.leftData.deviceMarketShow !== false) {
      d.leftData.deviceMarketShow = false;
      modified = true;
    }
    if (Array.isArray(d.rightData) && d.rightData.length > 0) {
      d.rightData = [];
      modified = true;
    }
    if (d.defaultData && typeof d.defaultData === 'object' && Object.keys(d.defaultData).length > 0) {
      d.defaultData = {};
      modified = true;
    }
  }
  if ((REMOVE_RED_DOT || REMOVE_MY_PROMO) && d.showRedDotFlag && d.showRedDotFlag !== '0') {
    d.showRedDotFlag = '0';
    modified = true;
  }

  if (modified) log('getDeviceInfo: disabled My Device promo display & red dot');
  return modified;
}

function cleanMyPrecisionActivity(obj) {
  if (!REMOVE_MY_PROMO || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  // Set precisionKeyAndActivityMoveOut = "1" so the client hides the floor instead of falling back to default icons
  if (d.precisionKeyAndActivityMoveOut !== '1') {
    d.precisionKeyAndActivityMoveOut = '1';
    modified = true;
  }
  if (Array.isArray(d.goods) && d.goods.length > 0) {
    log('precisionKeyAndActivity: moved out & cleared ' + d.goods.length + ' promo grid items');
    d.goods = [];
    modified = true;
  }

  return modified;
}

function cleanMyRecommend(obj) {
  if (!REMOVE_MY_PROMO || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;
  if (d.myRecommendShowFlag) { d.myRecommendShowFlag = false; modified = true; }
  if (Array.isArray(d.pageList) && d.pageList.length > 0) { d.pageList = []; modified = true; }
  if (modified) log('myRecommend: removed My Page recommendation cards');
  return modified;
}

function cleanMyPoints(obj) {
  if (!obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;
  if (REMOVE_MY_PROMO) {
    if (d.myPointsShowFlag) { d.myPointsShowFlag = false; modified = true; }
    if (Array.isArray(d.goodsList) && d.goodsList.length > 0) { d.goodsList = []; modified = true; }
  }
  if (REMOVE_RED_DOT && d.myPointsRedShowFlag) {
    d.myPointsRedShowFlag = false;
    modified = true;
  }
  if (modified) log('myPoints: cleaned points promo & red dot');
  return modified;
}

function cleanMyRingtone(obj) {
  if (!REMOVE_MY_PROMO || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;
  if (d.showFlag) { d.showFlag = false; modified = true; }
  if (Array.isArray(d.goodsList) && d.goodsList.length > 0) { d.goodsList = []; modified = true; }
  if (modified) log('myColorfulRingtone: removed ringtone GIF promo card');
  return modified;
}

function cleanCopywritingAd(obj) {
  if (!REMOVE_MY_PROMO || !obj || typeof obj !== 'object') return false;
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
  } else if (url.indexOf('/mobileService/activity/getClientNoticeProIds.htm') !== -1) {
    modified = cleanNoticeProIds(obj);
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
  } else if (url.indexOf('/clientMyPage/v1/api/getMyUnicomDate') !== -1) {
    modified = cleanMyUnicomDate(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/newUserInfo') !== -1) {
    modified = cleanMyNewUserInfo(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/aggregateFloorConfig') !== -1) {
    modified = cleanMyAggregateFloorConfig(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/getDeviceInfo') !== -1) {
    modified = cleanMyDeviceInfo(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/precisionKeyAndActivity') !== -1) {
    modified = cleanMyPrecisionActivity(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/myRecommend') !== -1) {
    modified = cleanMyRecommend(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/myPoints') !== -1) {
    modified = cleanMyPoints(obj);
  } else if (url.indexOf('/clientMyPage/v1/api/myColorfulRingtone') !== -1) {
    modified = cleanMyRingtone(obj);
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
