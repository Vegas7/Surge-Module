/**
 * Damai (大麦) iOS AdBlock & UI Purification Script for Surge
 *
 * Targets (verified against live Damai iOS v9.0.42 MTOP captures):
 *  0. zstd transport handling (http-request):
 *     - Strips `zstd` & `Sec-Available-Dictionary` from MTOP `Accept-Encoding`
 *       so Surge receives standard gzip and decompresses bodies cleanly (notably
 *       `mtop.damai.mec.aristotle.get` and `mtop.film.pfusercenter.membercenter.get.v2`).
 *  1. Splash Ads (`removeSplash`):
 *     - `mtop.damai.wireless.home.welcome/1.3`: clears `data.adList`.
 *     - `mtop.film.independentadvertiseapi.querypreloadadvlist/1.0`: clears `data.adList`.
 *     - `mtop.damai.wireless.home.startupconfig/1.0`: clears `kaijiHotGrabWindows`,
 *       disables `kaijiHotSwitch`, and clears `ykExt`.
 *  2. Popups & Video Popups (`removePopup`):
 *     - `mtop.damai.mec.popup.get/1.0`: strips all popup/video payload keys while
 *       preserving safe metadata (`sceneTypes`, `sceneType`, `serverTime`, `spmab`).
 *     - `mtop.damai.wireless.home.appglobalconfig/1.0`: clears `data.pop` & `data.headLottie`.
 *     - `mtop.damai.mec.aristotle.get/3.0` (`dm_startup_dispatch_b`): empties startup
 *       dispatch popup list (`dm_startup_dispatch_want`).
 *  3. Floating Ads & Widgets (`removeFloat`):
 *     - `mtop.damai.wireless.home.float/2.6`: resets `data` to `{ navLottie: [] }`.
 *     - `mtop.damai.mec.aristotle.get/3.0` (`pioneer_home`): removes sidebar AI float
 *       fields (`aiUrl`, `aiLottieUrl`, `aiLottieAmbientUrl`) from `data.data.top`.
 *  4. VIP Member Center Popup (`removeVipPopup`):
 *     - `mtop.film.pfusercenter.membercenter.get.v2/1.0` (`pf_member_center_v2`):
 *       removes the full-screen promo popup node `member_center_popup_v2` (type `8035`)
 *       while preserving all member level, benefits, and score mall cards.
 *  5. Optional Homepage Banner (`removeHomeBanner`, default false):
 *     - `mtop.damai.mec.aristotle.get/3.0` (`pioneer_home`): removes
 *       `dm_home_supper_banner` (type `7550`).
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
const REMOVE_VIP_POPUP = args.removeVipPopup !== false;
const REMOVE_HOME_BANNER = args.removeHomeBanner === true;
const DEBUG = args.debug === true;

function log(msg) {
  if (DEBUG) console.log('[DamaiAdBlock] ' + msg);
}

// ============================================================
// Mode 1: http-request (strip zstd so Surge auto-decompresses gzip)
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

function cleanSplashList(obj, tag) {
  if (!REMOVE_SPLASH || !obj || !obj.data || typeof obj.data !== 'object') return false;
  let modified = false;
  for (const key of ['adList', 'ads', 'list', 'splashList']) {
    if (Array.isArray(obj.data[key]) && obj.data[key].length > 0) {
      log(tag + ': cleared data.' + key + ' (' + obj.data[key].length + ' items)');
      obj.data[key] = [];
      modified = true;
    }
  }
  return modified;
}

function cleanStartupConfig(obj) {
  if ((!REMOVE_SPLASH && !REMOVE_POPUP) || !obj || !obj.data || typeof obj.data !== 'object') {
    return false;
  }
  const d = obj.data;
  let modified = false;

  if (Array.isArray(d.kaijiHotGrabWindows) && d.kaijiHotGrabWindows.length > 0) {
    d.kaijiHotGrabWindows = [];
    modified = true;
  }
  if (d.kaijiHotSwitch && d.kaijiHotSwitch !== 'off') {
    d.kaijiHotSwitch = 'off';
    modified = true;
  }
  if (d.ykExt && typeof d.ykExt === 'object' && Object.keys(d.ykExt).length > 0) {
    d.ykExt = {};
    modified = true;
  }

  if (modified) log('startupconfig: neutralized startup promo/grab windows');
  return modified;
}

function cleanAppGlobalConfig(obj) {
  if (!REMOVE_POPUP || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  let modified = false;

  if (d.pop && typeof d.pop === 'object' && Object.keys(d.pop).length > 0) {
    d.pop = {};
    modified = true;
  }
  if (d.headLottie && typeof d.headLottie === 'object' && Object.keys(d.headLottie).length > 0) {
    d.headLottie = {};
    modified = true;
  }

  if (modified) log('appglobalconfig: cleared data.pop & data.headLottie');
  return modified;
}

function cleanMecPopup(obj) {
  if (!REMOVE_POPUP || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  const safeKeys = {
    sceneTypes: true,
    sceneType: true,
    serverTime: true,
    spmab: true,
    traceId: true
  };
  let modified = false;
  const removed = [];

  for (const k of Object.keys(d)) {
    if (!safeKeys[k]) {
      removed.push(k);
      delete d[k];
      modified = true;
    }
  }

  if (modified) log('mec.popup.get: stripped popup keys [' + removed.join(', ') + ']');
  return modified;
}

function cleanHomeFloat(obj) {
  if (!REMOVE_FLOAT || !obj || !obj.data || typeof obj.data !== 'object') return false;
  const d = obj.data;
  const keys = Object.keys(d);
  const alreadyClean =
    keys.length === 1 &&
    keys[0] === 'navLottie' &&
    Array.isArray(d.navLottie) &&
    d.navLottie.length === 0;

  if (alreadyClean) return false;

  obj.data = { navLottie: [] };
  log('home.float: cleared floating ad & navLottie payload (prev keys: ' + keys.join(', ') + ')');
  return true;
}

function filterAristotleL2Nodes(rootData, predicate, tag) {
  if (!rootData || !Array.isArray(rootData.nodes)) return false;
  let modified = false;
  const nextL1 = [];

  for (const n1 of rootData.nodes) {
    if (!n1 || !Array.isArray(n1.nodes)) {
      nextL1.push(n1);
      continue;
    }
    const before = n1.nodes.length;
    const removed = [];
    n1.nodes = n1.nodes.filter(function (n2) {
      if (predicate(n2)) {
        const cid = (n2 && n2.data && n2.data.componentId) || (n2 && n2.type) || 'unknown';
        removed.push(String(cid));
        return false;
      }
      return true;
    });
    if (n1.nodes.length !== before) {
      modified = true;
      log(tag + ': removed L2 node(s) [' + removed.join(', ') + ']');
    }
    if (n1.nodes.length > 0) {
      nextL1.push(n1);
    }
  }

  if (modified) {
    rootData.nodes = nextL1;
  }
  return modified;
}

function cleanAristotle(obj) {
  if (!obj || !obj.data || typeof obj.data !== 'object') return false;
  const root = obj.data;
  const pageName = String((root.data && root.data.pageName) || '');
  let modified = false;

  // 1) Startup dispatch popup page (`dm_startup_dispatch_b`)
  if (REMOVE_POPUP && pageName === 'dm_startup_dispatch_b' && Array.isArray(root.nodes)) {
    for (const n1 of root.nodes) {
      if (!n1 || !Array.isArray(n1.nodes)) continue;
      for (const n2 of n1.nodes) {
        if (!n2 || !Array.isArray(n2.nodes)) continue;
        const cid = String((n2.data && n2.data.componentId) || '');
        if (cid === 'dm_startup_dispatch_want' || cid.indexOf('startup_dispatch') !== -1) {
          for (const n3 of n2.nodes) {
            if (n3 && n3.data && Array.isArray(n3.data.list) && n3.data.list.length > 0) {
              log('aristotle[' + pageName + ']: cleared ' + cid + ' list (' + n3.data.list.length + ')');
              n3.data.list = [];
              modified = true;
            }
          }
        }
      }
    }
  }

  // 2) Homepage (`pioneer_home`)
  if (pageName === 'pioneer_home') {
    // Remove AI floating sidebar button metadata from top header
    if (REMOVE_FLOAT && root.data && root.data.top && typeof root.data.top === 'object') {
      const top = root.data.top;
      const aiKeys = ['aiUrl', 'aiLottieUrl', 'aiLottieAmbientUrl'];
      const removedAi = [];
      for (const k of aiKeys) {
        if (Object.prototype.hasOwnProperty.call(top, k)) {
          delete top[k];
          removedAi.push(k);
          modified = true;
        }
      }
      if (removedAi.length > 0) {
        log('aristotle[pioneer_home]: removed top AI float keys [' + removedAi.join(', ') + ']');
      }
    }

    // Optional: remove homepage top promo banner (`dm_home_supper_banner` / type 7550)
    if (REMOVE_HOME_BANNER) {
      const bannerRemoved = filterAristotleL2Nodes(
        root,
        function (n2) {
          if (!n2 || typeof n2 !== 'object') return false;
          const cid = String((n2.data && n2.data.componentId) || '');
          return cid === 'dm_home_supper_banner' || String(n2.type) === '7550';
        },
        'aristotle[pioneer_home]'
      );
      if (bannerRemoved) modified = true;
    }
  }

  // 3) Defensive: strip any explicit popup component embedded in Aristotle pages
  if (REMOVE_POPUP) {
    const popupRemoved = filterAristotleL2Nodes(
      root,
      function (n2) {
        if (!n2 || typeof n2 !== 'object') return false;
        const cid = String((n2.data && n2.data.componentId) || '');
        return /(?:^|_)popup(?:_|$)/i.test(cid);
      },
      'aristotle[' + (pageName || 'unknown') + ']'
    );
    if (popupRemoved) modified = true;
  }

  return modified;
}

function cleanMemberCenterV2(obj) {
  if (!REMOVE_VIP_POPUP || !obj || !obj.data || typeof obj.data !== 'object') return false;
  return filterAristotleL2Nodes(
    obj.data,
    function (n2) {
      if (!n2 || typeof n2 !== 'object') return false;
      const cid = String((n2.data && n2.data.componentId) || '');
      return (
        String(n2.type) === '8035' ||
        cid === 'member_center_popup_v2' ||
        /popup/i.test(cid)
      );
    },
    'membercenter.get.v2'
  );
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
  if (url.indexOf('mtop.damai.wireless.home.welcome') !== -1) {
    modified = cleanSplashList(obj, 'home.welcome');
  } else if (url.indexOf('mtop.film.independentadvertiseapi.querypreloadadvlist') !== -1) {
    modified = cleanSplashList(obj, 'querypreloadadvlist');
  } else if (url.indexOf('mtop.damai.wireless.home.startupconfig') !== -1) {
    modified = cleanStartupConfig(obj);
  } else if (url.indexOf('mtop.damai.wireless.home.appglobalconfig') !== -1) {
    modified = cleanAppGlobalConfig(obj);
  } else if (url.indexOf('mtop.damai.mec.popup.get') !== -1) {
    modified = cleanMecPopup(obj);
  } else if (url.indexOf('mtop.damai.wireless.home.float') !== -1) {
    modified = cleanHomeFloat(obj);
  } else if (url.indexOf('mtop.damai.mec.aristotle.get') !== -1) {
    modified = cleanAristotle(obj);
  } else if (url.indexOf('mtop.film.pfusercenter.membercenter.get.v2') !== -1) {
    modified = cleanMemberCenterV2(obj);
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
