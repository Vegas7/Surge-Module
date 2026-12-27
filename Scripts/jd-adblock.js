/**
 * 京东 (JD iOS) 去广告与界面净化脚本
 * 适用于 Surge (http-response, requires-body=1)
 *
 * 覆盖接口（https://api.m.jd.com/client.action?functionId=...）：
 *   1. start / queryMaterialAdverts : 清除开屏广告素材与展示次数
 *   2. welcomeHome                  : 移除首页右上角轮换推广小模块（promotionTabs，如亲子陪伴/秒杀直降/缴水电费等）
 *   3. personinfoBusiness           : 移除「我的」页面「邀您来调研」NPS 悬浮框（floatLayer）
 *   4. readCustomSurfaceList        : 移除底部导航栏「逛」模块（functionId=find）并重排剩余标签位置
 *
 * 模块参数（通过 $argument 传入）：
 *   - removeSplash=true|false       (默认 true)  是否屏蔽开屏广告
 *   - removeHomeTopRight=true|false (默认 true)  是否移除首页右上角推广小模块
 *   - removeMySurvey=true|false     (默认 true)  是否移除「我的」页面调研悬浮框
 *   - removeGuangTab=true|false     (默认 true)  是否移除底部工具栏「逛」模块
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
  const REMOVE_MY_SURVEY = args.removeMySurvey !== false;
  const REMOVE_GUANG_TAB = args.removeGuangTab !== false;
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
      if (REMOVE_HOME_TOP_RIGHT && cleanWelcomeHome(obj, stats)) {
        modified = true;
      }
    } else if (functionId === 'personinfoBusiness') {
      if (REMOVE_MY_SURVEY && cleanPersonInfo(obj, stats)) {
        modified = true;
      }
    } else if (functionId === 'readCustomSurfaceList') {
      if (REMOVE_GUANG_TAB && cleanBottomTabBar(obj, stats)) {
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
 * 2. 清除首页右上角推广轮换小模块（welcomeHome.promotionTabs）
 */
function cleanWelcomeHome(obj, stats) {
  let changed = false;

  if (obj.promotionTabs) {
    const count =
      obj.promotionTabs.content && Array.isArray(obj.promotionTabs.content.data)
        ? obj.promotionTabs.content.data.length
        : 0;
    delete obj.promotionTabs;
    stats.push('removed welcomeHome.promotionTabs(' + count + ')');
    changed = true;
  }

  return changed;
}

/**
 * 3. 清除「我的」页面「邀您来调研」悬浮框（personinfoBusiness.floors[*].data.floatLayer）
 */
function cleanPersonInfo(obj, stats) {
  let changed = false;

  if (Array.isArray(obj.floors)) {
    for (let i = 0; i < obj.floors.length; i++) {
      const floor = obj.floors[i];
      if (floor && floor.data && floor.data.floatLayer) {
        const key = floor.data.floatLayer.functionKey || floor.data.floatLayer.functionId || 'floatLayer';
        delete floor.data.floatLayer;
        stats.push('removed personinfoBusiness.floatLayer(' + key + ')');
        changed = true;
      }
    }
  }

  return changed;
}

/**
 * 4. 移除底部工具栏「逛」模块（readCustomSurfaceList）
 */
function isGuangTab(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.functionId === 'find') return true;
  if (item.clickEventId === 'Discover') return true;
  if (item.modelIos === 'JDFindRootViewController') return true;
  if (item.lableName === '逛' || item.cutLabelName === '逛' || item.tabNameSelected === '逛') return true;
  return false;
}

function cleanBottomTabBar(obj, stats) {
  let changed = false;
  const res = obj && obj.result;
  if (!res || typeof res !== 'object') return false;

  if (typeof res.navigationOrder === 'string' && res.navigationOrder.indexOf('find') !== -1) {
    const newOrder = res.navigationOrder
      .split(',')
      .filter(function (id) {
        return id.trim() !== 'find';
      })
      .join(',');
    if (newOrder !== res.navigationOrder) {
      res.navigationOrder = newOrder;
      stats.push('navigationOrder=' + newOrder);
      changed = true;
    }
  }

  if (res.modeMap && typeof res.modeMap === 'object') {
    const modeKeys = Object.keys(res.modeMap);
    for (let i = 0; i < modeKeys.length; i++) {
      const mode = res.modeMap[modeKeys[i]];
      if (!mode || typeof mode !== 'object') continue;

      const listNames = ['navigationAll', 'navigationCustom'];
      for (let j = 0; j < listNames.length; j++) {
        const listKey = listNames[j];
        if (Array.isArray(mode[listKey])) {
          const before = mode[listKey].length;
          const filtered = mode[listKey].filter(function (item) {
            return !isGuangTab(item);
          });
          if (filtered.length !== before) {
            for (let k = 0; k < filtered.length; k++) {
              if (filtered[k] && typeof filtered[k].position === 'number') {
                filtered[k].position = k + 1;
              }
            }
            mode[listKey] = filtered;
            stats.push(modeKeys[i] + '.' + listKey + ':' + before + '->' + filtered.length);
            changed = true;
          }
        }
      }
    }
  }

  return changed;
}
