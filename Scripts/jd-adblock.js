/**
 * 京东 (JD iOS) 去广告与界面净化脚本
 * 适用于 Surge (http-response, requires-body=1)
 *
 * 覆盖接口（https://api.m.jd.com/client.action?functionId=...）：
 *   1. start / queryMaterialAdverts : 清除开屏广告素材与展示次数
 *   2. welcomeHome                  : 移除首页右上角轮换推广小模块（promotionTabs）及首页中部图标/卡片/大促横幅（dynamicIcon / hybrid）
 *   3. personinfoBusiness           : 移除「我的」页面「邀您来调研」悬浮框（floatLayer）、左上角点评条（newsInfo）、大促/盲盒推广卡（bigSaleFloor / cardList / cardListStatic）及底部「为你推荐/潮流好货」（recommendfloor）
 *   4. readCustomSurfaceList        : 静音底部工具栏「逛」模块（关闭角标/动效/推广素材，保留 5 格防回退）
 *   5. cornerCarousel               : 清除「逛」底部角标轮播、呼吸动效与冷启动预加载/预渲染
 *   6. getBubbleInfo                : 关闭底部导航栏红点与角标气泡开关
 *   7. basicConfig / msgConfig / uniformRecommend*: 关闭「消息」页面底部推荐抽屉总开关（JDMessage.recommendfloor / recommendfeeds / stickyFoldBar、feedStickyBottom）并清空消息中心专属推荐流（source=101 / recommend_message_tab）
 *
 * 模块参数（通过 $argument 传入）：
 *   - removeSplash=true|false       (默认 true)  是否屏蔽开屏广告
 *   - removeHomeTopRight=true|false (默认 true)  是否移除首页右上角推广小模块
 *   - removeHomeMiddle=true|false   (默认 true)  是否移除首页中部图标栏与推广卡片（秒杀图标栏/国补/品质生活/9.9包邮/直播/大促横幅）
 *   - removeMySurvey=true|false     (默认 true)  是否移除「我的」页面调研悬浮框
 *   - removeMyPromo=true|false      (默认 true)  是否移除「我的」页面左上角点评条与大促/签到盲盒推广卡
 *   - removeMyRecommend=true|false  (默认 true)  是否移除「我的」页面底部「为你推荐 / 潮流好货」模块
 *   - muteGuangTab=true|false       (默认 true)  是否静音底部工具栏「逛」模块（关红点/角标/动效/预加载）
 *   - removeMsgRecommend=true|false (默认 true)  是否移除「消息」页面底部可上下拉的推荐内容
 *   - debug=true|false              (默认 false) 是否在 Surge 日志中输出净化详情
 */

const url = ($request && $request.url) || '';
const rawBody = ($response && $response.body) || '';

if (!rawBody) {
  $done({});
} else {
  const args = parseArgs(typeof $argument === 'string' ? $argument : '');
  const REMOVE_SPLASH = args.removeSplash !== false;
  const REMOVE_HOME_TOP_RIGHT = args.removeHomeTopRight !== false;
  const REMOVE_HOME_MIDDLE = args.removeHomeMiddle !== false;
  const REMOVE_MY_SURVEY = args.removeMySurvey !== false;
  const REMOVE_MY_PROMO = args.removeMyPromo !== false;
  const REMOVE_MY_RECOMMEND = args.removeMyRecommend !== false;
  const MUTE_GUANG_TAB = args.muteGuangTab !== false;
  const REMOVE_MSG_RECOMMEND = args.removeMsgRecommend !== false;
  const DEBUG = args.debug === true;

  try {
    const fnMatch = url.match(/[?&]functionId=([^&]+)/i);
    const functionId = fnMatch ? decodeURIComponent(fnMatch[1]) : '';
    const obj = JSON.parse(rawBody);
    const stats = [];
    let modified = false;

    if (functionId === 'start' || functionId === 'queryMaterialAdverts') {
      if (REMOVE_SPLASH && cleanStartAd(obj, stats)) {
        modified = true;
      }
    } else if (functionId === 'welcomeHome') {
      if ((REMOVE_HOME_TOP_RIGHT || REMOVE_HOME_MIDDLE) && cleanWelcomeHome(obj, stats, REMOVE_HOME_TOP_RIGHT, REMOVE_HOME_MIDDLE)) {
        modified = true;
      }
    } else if (functionId === 'personinfoBusiness') {
      if (
        (REMOVE_MY_SURVEY || REMOVE_MY_PROMO || REMOVE_MY_RECOMMEND) &&
        cleanPersonInfo(obj, stats, REMOVE_MY_SURVEY, REMOVE_MY_PROMO, REMOVE_MY_RECOMMEND)
      ) {
        modified = true;
      }
    } else if (functionId === 'readCustomSurfaceList') {
      if (MUTE_GUANG_TAB && muteGuangInTabBar(obj, stats)) {
        modified = true;
      }
    } else if (functionId === 'cornerCarousel') {
      if (MUTE_GUANG_TAB && cleanCornerCarousel(obj, stats)) {
        modified = true;
      }
    } else if (functionId === 'getBubbleInfo') {
      if (MUTE_GUANG_TAB && cleanBubbleInfo(obj, stats)) {
        modified = true;
      }
    } else if (functionId === 'basicConfig') {
      if (cleanBasicConfig(obj, stats, REMOVE_MSG_RECOMMEND, REMOVE_MY_RECOMMEND)) {
        modified = true;
      }
    } else if (functionId === 'msgConfig') {
      if (REMOVE_MSG_RECOMMEND && cleanMsgConfig(obj, stats)) {
        modified = true;
      }
    } else if (functionId.indexOf('uniformRecommend') === 0) {
      if (
        (REMOVE_MSG_RECOMMEND || REMOVE_MY_RECOMMEND) &&
        cleanUniformRecommend(obj, stats, functionId, REMOVE_MSG_RECOMMEND, REMOVE_MY_RECOMMEND)
      ) {
        modified = true;
      }
    }

    if (DEBUG) {
      console.log(
        '[JD-AdBlock] functionId=' +
          functionId +
          ' modified=' +
          modified +
          ' actions=' +
          (stats.length ? stats.join('; ') : 'none')
      );
    }

    if (modified) {
      $done({ body: JSON.stringify(obj) });
    } else {
      $done({});
    }
  } catch (err) {
    console.log('[JD-AdBlock] parse/process error: ' + err);
    $done({});
  }
}

function parseArgs(str) {
  const out = {};
  if (!str) return out;
  const parts = str.split('&');
  for (let i = 0; i < parts.length; i++) {
    const kv = parts[i].split('=');
    if (!kv[0]) continue;
    const key = kv[0].trim();
    const val = (kv[1] || '').trim().toLowerCase();
    if (val === 'true' || val === '1') out[key] = true;
    else if (val === 'false' || val === '0') out[key] = false;
    else out[key] = val;
  }
  return out;
}

/**
 * 1. 清除开屏广告（start / queryMaterialAdverts）
 */
function cleanStartAd(obj, stats) {
  let changed = false;

  if (Array.isArray(obj.images) && obj.images.length > 0) {
    stats.push('cleared start.images(' + obj.images.length + ')');
    obj.images = [];
    changed = true;
  }
  if (typeof obj.showTimesDaily === 'number' && obj.showTimesDaily !== 0) {
    obj.showTimesDaily = 0;
    changed = true;
  } else if (typeof obj.showTimesDaily === 'string' && obj.showTimesDaily !== '0') {
    obj.showTimesDaily = '0';
    changed = true;
  }
  if (obj.countdown && obj.countdown !== 0) {
    obj.countdown = 0;
    changed = true;
  }
  if (obj.data && typeof obj.data === 'object') {
    if (Array.isArray(obj.data)) {
      if (obj.data.length > 0) {
        stats.push('cleared start.data[' + obj.data.length + ']');
        obj.data = [];
        changed = true;
      }
    } else {
      const listKeys = ['images', 'adList', 'list', 'materialList', 'splashList'];
      for (let i = 0; i < listKeys.length; i++) {
        const k = listKeys[i];
        if (Array.isArray(obj.data[k]) && obj.data[k].length > 0) {
          stats.push('cleared start.data.' + k + '(' + obj.data[k].length + ')');
          obj.data[k] = [];
          changed = true;
        }
      }
    }
  }

  return changed;
}

/**
 * 2. 清除首页右上角推广轮换小模块（promotionTabs）及首页中部图标/推广卡片（dynamicIcon / hybrid）
 */
function cleanWelcomeHome(obj, stats, removeTopRight, removeMiddle) {
  let changed = false;

  if (removeTopRight && obj.promotionTabs) {
    const count =
      obj.promotionTabs.content && Array.isArray(obj.promotionTabs.content.data)
        ? obj.promotionTabs.content.data.length
        : 0;
    delete obj.promotionTabs;
    stats.push('removed welcomeHome.promotionTabs(' + count + ')');
    changed = true;
  }

  if (removeMiddle && Array.isArray(obj.floorList)) {
    const removedTypes = [];
    const filtered = obj.floorList.filter(function (floor) {
      if (!floor || typeof floor !== 'object') return true;
      if (floor.type === 'dynamicIcon' || floor.type === 'hybrid') {
        removedTypes.push(floor.type + ':' + (floor.floorId || ''));
        return false;
      }
      return true;
    });
    if (filtered.length !== obj.floorList.length) {
      obj.floorList = filtered;
      stats.push('removed welcomeHome.floors(' + removedTypes.join(',') + ')');
      changed = true;
    }
  }

  return changed;
}

/**
 * 3. 清除「我的」页面调研悬浮框（floatLayer）、左上角点评条（newsInfo）、大促/盲盒卡（bigSaleFloor / cardList）及底部推荐（recommendfloor）
 */
function cleanPersonInfo(obj, stats, removeSurvey, removePromo, removeRecommend) {
  let changed = false;

  if (Array.isArray(obj.floors)) {
    const keptFloors = [];
    for (let i = 0; i < obj.floors.length; i++) {
      const floor = obj.floors[i];
      if (!floor) continue;

      if (
        removeRecommend &&
        (floor.mId === 'recommendfloor' ||
          floor.refId === 'recommendfloor' ||
          (typeof floor.bId === 'string' && floor.bId.indexOf('recommendfloor') === 0))
      ) {
        stats.push('removed personinfoBusiness.recommendfloor(' + (floor.bId || floor.mId) + ')');
        changed = true;
        continue;
      }

      if (floor.data) {
        if (removeSurvey && floor.data.floatLayer) {
          const key = floor.data.floatLayer.functionKey || floor.data.floatLayer.functionId || 'floatLayer';
          delete floor.data.floatLayer;
          stats.push('removed personinfoBusiness.floatLayer(' + key + ')');
          changed = true;
        }

        if (removePromo && floor.data.tnData && typeof floor.data.tnData === 'object') {
          const td = floor.data.tnData;
          if (td.newsInfo) {
            delete td.newsInfo;
            stats.push('removed personinfoBusiness.newsInfo');
            changed = true;
          }
          if (td.bigSaleFloor) {
            delete td.bigSaleFloor;
            stats.push('removed personinfoBusiness.bigSaleFloor');
            changed = true;
          }
          if (td.cardList) {
            delete td.cardList;
            stats.push('removed personinfoBusiness.cardList');
            changed = true;
          }
          if (td.cardListStatic) {
            delete td.cardListStatic;
            stats.push('removed personinfoBusiness.cardListStatic');
            changed = true;
          }
        }
      }

      keptFloors.push(floor);
    }

    if (keptFloors.length !== obj.floors.length) {
      obj.floors = keptFloors;
    }
  }

  return changed;
}

/**
 * 4. 静音底部工具栏「逛」模块（readCustomSurfaceList）
 * 保留 5 格结构避免客户端回退默认配置，彻底关闭「逛」的角标、上游推广素材与 Lottie 动效
 */
function isGuangTab(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.functionId === 'find') return true;
  if (item.clickEventId === 'Discover') return true;
  if (item.modelIos === 'JDFindRootViewController') return true;
  if (item.lableName === '逛' || item.cutLabelName === '逛' || item.tabNameSelected === '逛') return true;
  return false;
}

function muteGuangInTabBar(obj, stats) {
  let changed = false;
  const res = obj && obj.result;
  if (!res || typeof res !== 'object') return false;

  if (res.modeMap && typeof res.modeMap === 'object') {
    const modeKeys = Object.keys(res.modeMap);
    for (let i = 0; i < modeKeys.length; i++) {
      const mode = res.modeMap[modeKeys[i]];
      if (!mode || typeof mode !== 'object') continue;

      const listNames = ['navigationAll', 'navigationCustom'];
      for (let j = 0; j < listNames.length; j++) {
        const list = mode[listNames[j]];
        if (!Array.isArray(list)) continue;

        for (let k = 0; k < list.length; k++) {
          const item = list[k];
          if (!isGuangTab(item)) continue;

          if (item.angleSwitch !== 0) {
            item.angleSwitch = 0;
            changed = true;
          }
          if (item.upStreamMaterial !== 0) {
            item.upStreamMaterial = 0;
            changed = true;
          }
          if (item.bigIconIsOpen && item.bigIconIsOpen !== '0') {
            item.bigIconIsOpen = '0';
            changed = true;
          }
          if (item.bigIntroLottieFlag && item.bigIntroLottieFlag !== 0) {
            item.bigIntroLottieFlag = 0;
            changed = true;
          }
          if (item.joyLottieUrl) {
            item.joyLottieUrl = '';
            item.joyLottieUrlMd5 = '';
            changed = true;
          }
          if (item.effectIntroLottieUrl) {
            item.effectIntroLottieUrl = '';
            item.effectIntroLottieUrlMd5 = '';
            changed = true;
          }
          stats.push('muted ' + modeKeys[i] + '.find');
        }
      }
    }
  }

  return changed;
}

/**
 * 5. 清除「逛」角标轮播、呼吸动效与冷启动预加载（cornerCarousel）
 */
function cleanCornerCarousel(obj, stats) {
  if (!obj || !obj.data || typeof obj.data !== 'object') return false;
  let changed = false;
  const d = obj.data;

  if (d.cornerInfoList !== null) {
    d.cornerInfoList = null;
    changed = true;
  }
  if (d.breathingState !== 0) {
    d.breathingState = 0;
    changed = true;
  }
  if (d.dailyLimit !== 0) {
    d.dailyLimit = 0;
    changed = true;
  }
  if (d.coldStart && typeof d.coldStart === 'object') {
    if (d.coldStart.preMaterial !== null) {
      d.coldStart.preMaterial = null;
      changed = true;
    }
    if (Array.isArray(d.coldStart.abConfig) && d.coldStart.abConfig.length > 0) {
      d.coldStart.abConfig = [];
      changed = true;
    }
  }
  if (d.switchRule && typeof d.switchRule === 'object' && d.switchRule.globalSwitch !== false) {
    d.switchRule.globalSwitch = false;
    changed = true;
  }

  if (changed) stats.push('muted cornerCarousel');
  return changed;
}

/**
 * 6. 关闭底部导航红点与角标开关（getBubbleInfo）
 */
function cleanBubbleInfo(obj, stats) {
  if (!obj || typeof obj !== 'object') return false;
  let changed = false;

  if (Array.isArray(obj.result)) {
    for (let i = 0; i < obj.result.length; i++) {
      const item = obj.result[i];
      if (!item || typeof item !== 'object') continue;
      if (item.redPointSwitch !== '0') {
        item.redPointSwitch = '0';
        changed = true;
      }
      if (item.angleSwitch !== '0') {
        item.angleSwitch = '0';
        changed = true;
      }
      if (item.redPointShowSwitch !== '0') {
        item.redPointShowSwitch = '0';
        changed = true;
      }
    }
  }
  if (obj.islandConfig && obj.islandConfig !== false) {
    obj.islandConfig = false;
    changed = true;
  }

  if (changed) stats.push('disabled getBubbleInfo redPoint/angle');
  return changed;
}

/**
 * 7a. 关闭「消息」页底部推荐抽屉及「我的」页推荐缓存开关（basicConfig）
 */
function cleanBasicConfig(obj, stats, removeMsgRec, removeMyRec) {
  if (!obj || !obj.data || typeof obj.data !== 'object') return false;
  let changed = false;

  if (removeMsgRec) {
    const jm = obj.data.JDMessage;
    if (jm && typeof jm === 'object') {
      if (jm.recommendfloor && jm.recommendfloor.support_recommendfloor !== '0') {
        jm.recommendfloor.support_recommendfloor = '0';
        changed = true;
      }
      if (jm.recommendfeeds) {
        if (jm.recommendfeeds.support_recommendfeeds !== '0') {
          jm.recommendfeeds.support_recommendfeeds = '0';
          changed = true;
        }
        if (jm.recommendfeeds.fetchfeeds_api !== '0') {
          jm.recommendfeeds.fetchfeeds_api = '0';
          changed = true;
        }
      }
      if (jm.stickyFoldBar && jm.stickyFoldBar.support_stickyFoldBar !== '0') {
        jm.stickyFoldBar.support_stickyFoldBar = '0';
        changed = true;
      }
      if (
        jm.MessagePerformanceOptimization &&
        jm.MessagePerformanceOptimization.enableAnchorEmptyUseCache !== '0'
      ) {
        jm.MessagePerformanceOptimization.enableAnchorEmptyUseCache = '0';
        changed = true;
      }
    }
  }

  const ur = obj.data.JDUniformRecommend;
  if (ur && typeof ur === 'object') {
    if (removeMsgRec) {
      if (ur.cacheCardCount && ur.cacheCardCount.value && ur.cacheCardCount.value['101'] !== '0') {
        ur.cacheCardCount.value['101'] = '0';
        changed = true;
      }
      if (
        ur.topPosition &&
        ur.topPosition.topPosition &&
        Array.isArray(ur.topPosition.topPosition.source) &&
        ur.topPosition.topPosition.source.indexOf('101') !== -1
      ) {
        ur.topPosition.topPosition.source = ur.topPosition.topPosition.source.filter(function (s) {
          return s !== '101' && s !== 101;
        });
        changed = true;
      }
    }
    if (removeMyRec) {
      if (
        ur.JDUniformRecommendmMyJdCache &&
        ur.JDUniformRecommendmMyJdCache.JDUniformRecommendmMyJdCache !== '0'
      ) {
        ur.JDUniformRecommendmMyJdCache.JDUniformRecommendmMyJdCache = '0';
        changed = true;
      }
    }
  }

  // 关闭京东 api.m.jd.com 私有非 TLS 加密长连接、JDCronet 与 HTTPDNS socketopt，避免每次翻页触发重试退避卡顿
  const fc = obj.data.JDFoundationConfig;
  if (fc && fc.NetworkConfig && typeof fc.NetworkConfig === 'object') {
    const nc = fc.NetworkConfig;
    if (nc.encryptTransmission !== '0') {
      nc.encryptTransmission = '0';
      changed = true;
    }
    if (nc.encryptDomainList) {
      nc.encryptDomainList = '';
      changed = true;
    }
    if (nc.encryptFailedThreshold !== 1) {
      nc.encryptFailedThreshold = 1;
      changed = true;
    }
    if (nc.dlbEnable !== '0') {
      nc.dlbEnable = '0';
      changed = true;
    }
  }
  const cr = obj.data.JDCronet;
  if (cr && typeof cr === 'object') {
    if (cr.enc_switch !== '') {
      cr.enc_switch = '';
      changed = true;
    }
    if (cr.enc_businessTask !== '') {
      cr.enc_businessTask = '';
      changed = true;
    }
  }
  const mp = obj.data.mPaaSABTest;
  if (mp && mp.quicUsePreConnect && typeof mp.quicUsePreConnect === 'object') {
    if (mp.quicUsePreConnect.enable !== '0') {
      mp.quicUsePreConnect.enable = '0';
      changed = true;
    }
  }
  const ht = obj.data.JDHttpToolKit;
  if (ht && ht.httpdns && typeof ht.httpdns === 'object') {
    if (ht.httpdns.httpdns !== '0') {
      ht.httpdns.httpdns = '0';
      changed = true;
    }
    if (ht.httpdns.socketopt !== '0') {
      ht.httpdns.socketopt = '0';
      changed = true;
    }
    if (ht.httpdns.socketBestIpOpt !== '0') {
      ht.httpdns.socketBestIpOpt = '0';
      changed = true;
    }
  }

  if (changed) stats.push('disabled basicConfig encryptTransmission, httpdns & recommend switches');
  return changed;
}

/**
 * 7b. 关闭「消息」页面底部吸底推荐抽屉实验开关（msgConfig）
 */
function cleanMsgConfig(obj, stats) {
  if (!obj || !obj.abtestResultMap || typeof obj.abtestResultMap !== 'object') return false;
  let changed = false;
  const map = obj.abtestResultMap;

  if (map.feedStickyBottom && map.feedStickyBottom.result) {
    if (map.feedStickyBottom.result.hitFeedStickyBottom !== '0') {
      map.feedStickyBottom.result.hitFeedStickyBottom = '0';
      map.feedStickyBottom.label = 'base';
      changed = true;
      stats.push('disabled msgConfig.feedStickyBottom');
    }
  }
  if (map.feedHeightTest && map.feedHeightTest.result) {
    if (map.feedHeightTest.result.feedHeight !== '0') {
      map.feedHeightTest.result.feedHeight = '0';
      changed = true;
      stats.push('zeroed msgConfig.feedHeightTest');
    }
  }

  return changed;
}

/**
 * 7b. 清空「消息」页面底部推荐流数据（uniformRecommend，仅匹配消息中心 source=101 / recommend_message_tab）
 */
function isMessageCenterRecommend(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj.tabs)) {
    for (let i = 0; i < obj.tabs.length; i++) {
      const t = obj.tabs[i];
      if (!t || typeof t !== 'object') continue;
      if (t.source === 101 || t.source === '101') return true;
      if (typeof t.spmId === 'string' && t.spmId.indexOf('a0121.b000130.') === 0) return true;
    }
  }
  if (obj.tabTnInfo && typeof obj.tabTnInfo === 'object') {
    const keys = Object.keys(obj.tabTnInfo);
    for (let i = 0; i < keys.length; i++) {
      const info = obj.tabTnInfo[keys[i]];
      if (
        info &&
        typeof info.fullGroupVersionCode === 'string' &&
        info.fullGroupVersionCode.indexOf('recommend_message_tab') !== -1
      ) {
        return true;
      }
    }
  }
  return false;
}

function isMyJdRecommend(obj, functionId) {
  if (!obj || typeof obj !== 'object') return false;
  if (functionId === 'uniformRecommend0') return true;
  if (Array.isArray(obj.tabs)) {
    for (let i = 0; i < obj.tabs.length; i++) {
      const t = obj.tabs[i];
      if (!t || typeof t !== 'object') continue;
      if (typeof t.spmId === 'string' && t.spmId.indexOf('a0110.b002019.') === 0) return true;
    }
  }
  return false;
}

function cleanUniformRecommend(obj, stats, functionId, removeMsgRec, removeMyRec) {
  let target = null;
  if (removeMsgRec && isMessageCenterRecommend(obj)) target = 'msg';
  else if (removeMyRec && isMyJdRecommend(obj, functionId)) target = 'myjd';
  if (!target) return false;

  const beforeWares = Array.isArray(obj.wareInfoList) ? obj.wareInfoList.length : 0;
  const beforeTabs = Array.isArray(obj.tabs) ? obj.tabs.length : 0;
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'code') delete obj[k];
  }
  obj.wareInfoList = [];
  obj.tabs = [];
  stats.push('stripped ' + target + ' ' + functionId + '(wares:' + beforeWares + ',tabs:' + beforeTabs + ')');
  return true;
}
