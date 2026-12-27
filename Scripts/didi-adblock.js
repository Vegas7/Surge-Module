/**
 * DiDi (滴滴出行) Homepage AdBlock & Cleanup for Surge (iOS / macOS)
 *
 * Targets: https://conf.diditaxi.com.cn/homepage/v1/other/fast
 * Removes homepage bottom promotional widgets:
 *   - homedown_car_rental    (靠谱租车)
 *   - homedown_banner        (热门活动推荐)
 *   - homedown_chartered_car (省心包车)
 *   - homedown_airticket     (滴滴机票)
 *   - homedown_hotel         (滴滴酒店)
 *   - plus optional homedown_* future widgets & homepage ad banners (communicate_card / super_banner_card)
 *
 * Optional $argument:
 *   removeAllHomeDown=true - Remove all homedown_* bottom promo widgets (default: true)
 *   removeBanner=true      - Also clear homepage floating/banner ad (communicate_card / super_banner_card) (default: true)
 *   debug=false            - Log removed card names to Surge script log (default: false)
 */

(function () {
  const body = typeof $response !== 'undefined' ? $response.body : null;
  if (!body || typeof body !== 'string') {
    return $done({});
  }

  const args = parseArgs(typeof $argument === 'string' ? $argument : '');
  const removeAllHomeDown = args.removeAllHomeDown !== 'false' && args.removeAllHomeDown !== '0';
  const removeBanner = args.removeBanner !== 'false' && args.removeBanner !== '0';
  const debug = args.debug === 'true' || args.debug === '1';

  const TARGET_WIDGETS = new Set([
    'homedown_car_rental',
    'homedown_banner',
    'homedown_chartered_car',
    'homedown_airticket',
    'homedown_hotel',
  ]);

  function parseArgs(raw) {
    const out = {};
    if (!raw) return out;
    raw.split('&').forEach((pair) => {
      const idx = pair.indexOf('=');
      if (idx > 0) {
        out[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
      }
    });
    return out;
  }

  function shouldRemoveWidget(id) {
    if (typeof id !== 'string') return false;
    if (TARGET_WIDGETS.has(id)) return true;
    if (removeAllHomeDown && id.startsWith('homedown_')) return true;
    return false;
  }

  let obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    if (debug) console.log('[DiDiAdBlock] JSON parse error: ' + e.message);
    return $done({});
  }

  const data = obj && obj.data;
  if (!data || typeof data !== 'object') {
    return $done({});
  }

  const removed = [];

  // 1. Clean bottom promotional widgets inside data.order_cards.widget_card
  const orderCards = data.order_cards;
  if (orderCards && typeof orderCards === 'object') {
    const widgetCard = orderCards.widget_card;
    if (widgetCard && widgetCard.data && typeof widgetCard.data === 'object') {
      const wData = widgetCard.data;

      if (wData.layout && typeof wData.layout === 'object') {
        if (Array.isArray(wData.layout.order)) {
          wData.layout.order = wData.layout.order.filter((id) => {
            if (shouldRemoveWidget(id)) {
              removed.push('widget:' + id);
              return false;
            }
            return true;
          });
        }
        if (wData.layout.disorder && typeof wData.layout.disorder === 'object') {
          Object.keys(wData.layout.disorder).forEach((id) => {
            if (shouldRemoveWidget(id)) {
              delete wData.layout.disorder[id];
              removed.push('widget_disorder:' + id);
            }
          });
        }
      }

      if (wData.instances && typeof wData.instances === 'object') {
        Object.keys(wData.instances).forEach((id) => {
          if (shouldRemoveWidget(id)) {
            delete wData.instances[id];
            if (!removed.includes('widget:' + id)) {
              removed.push('instance:' + id);
            }
          }
        });
      }
    }

    if (
      removeBanner &&
      orderCards.super_banner_card &&
      orderCards.super_banner_card.data &&
      typeof orderCards.super_banner_card.data === 'object' &&
      Object.keys(orderCards.super_banner_card.data).length > 0
    ) {
      orderCards.super_banner_card.data = {};
      removed.push('super_banner_card');
    }
  }

  // 2. Clean homepage daily operation / ad banner (communicate_card)
  const disorderCards = data.disorder_cards;
  if (
    removeBanner &&
    disorderCards &&
    typeof disorderCards === 'object' &&
    disorderCards.communicate_card &&
    disorderCards.communicate_card.data &&
    typeof disorderCards.communicate_card.data === 'object' &&
    Object.keys(disorderCards.communicate_card.data).length > 0
  ) {
    disorderCards.communicate_card.data = null;
    removed.push('communicate_card');
  }

  if (removed.length > 0) {
    if (debug) {
      console.log('[DiDiAdBlock] cleaned ' + removed.length + ' item(s): ' + removed.join(', '));
    }
    return $done({ body: JSON.stringify(obj) });
  }

  return $done({});
})();
