/**
 * 航旅纵横（Umetrip）iOS 去广告脚本（Surge binary-body-mode）
 *
 * 所有 /gateway/api/umetrip/native 响应均采用统一外层 Protobuf 封装：
 *   top.f5 = rpid (UTF-8 接口编号)
 *   top.f7 = { f1: payloadBytes, f2: status(0), f4: 0, ... }
 *
 * 覆盖接口（基于实测抓包）：
 *  1. rpid="1000019" (sns.umetrip.com)        -> 开屏页广告（清空 f3.f5、f4、f9，并将超时 f5 归零）
 *  2. rpid="1000028" (umestartup.umetrip.com) -> 启动 JSON 配置（advertTimeout / advertTotalTimeout / advertImageTimeout 归零）
 *  3. rpid="1420002" (appmsg.umetrip.com)     -> 首页运营中心弹窗（清空 f1.f5 及排期 f2/f3）
 *  4. rpid="1000002" (umehome.umetrip.com)    -> 首页探索 Tab（按需精准移除右上礼包图标、顶部 Banner、下方优惠券横幅、推广活动卡）
 *  5. rpid="1900001" (appmsg.umetrip.com)     -> 红点接口（仅移除 cashGiftBack / 领礼金 等营销红点，保留正常消息红点）
 */

"use strict";

function parseArgs(raw) {
  const out = {
    removeSplash: true,
    removePopup: true,
    removeTopBanner: true,
    removeTopGiftIcon: true,
    removeBottomCoupon: true,
    removeHomePromoCards: true,
    removeRedDotPromo: true,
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

function log(msg) {
  if (cfg.debug) {
    console.log(`[UmetripAdBlock] ${msg}`);
  }
}

// ---------- 纯 JS UTF-8 编解码（不依赖 TextDecoder / TextEncoder，兼容全版本 Surge JSC）----------
function bytesToUtf8(bytes) {
  let out = "";
  let i = 0;
  const len = bytes.length;
  while (i < len) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < len) {
      const b1 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < len) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < len) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      let cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += "\ufffd";
    }
  }
  return out;
}

function utf8ToBytes(str) {
  const arr = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const lo = str.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) {
      arr.push(cp);
    } else if (cp < 0x800) {
      arr.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      arr.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      arr.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    }
  }
  return new Uint8Array(arr);
}

// ---------- 无损 Protobuf Wire 解析与重编码（不依赖 BigInt，原样保留未改动字段字节）----------
function readVarintBytes(buf, pos) {
  const start = pos;
  let num = 0;
  let mult = 1;
  let count = 0;
  while (pos < buf.length && count < 10) {
    const b = buf[pos++];
    if (count < 7) {
      num += (b & 0x7f) * mult;
      mult *= 128;
    }
    count++;
    if ((b & 0x80) === 0) {
      return { num, raw: buf.subarray(start, pos), pos };
    }
  }
  return null;
}

function encodeVarintNum(n) {
  const out = [];
  let v = n >>> 0;
  if (n > 0xffffffff) {
    // 超过 32 位走浮点除法（长度/小整数足够精确）
    let f = Math.floor(n);
    while (f >= 0x80) {
      out.push((f % 128) | 0x80);
      f = Math.floor(f / 128);
    }
    out.push(f);
    return new Uint8Array(out);
  }
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return new Uint8Array(out);
}

function parseProto(buf) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    const tag = readVarintBytes(buf, pos);
    if (!tag) return null;
    pos = tag.pos;
    const f = Math.floor(tag.num / 8);
    const w = tag.num & 7;
    if (f <= 0 || f > 536870911) return null;

    if (w === 0) {
      const val = readVarintBytes(buf, pos);
      if (!val) return null;
      fields.push({ f, w, num: val.num, rawTag: tag.raw, raw: val.raw });
      pos = val.pos;
    } else if (w === 1) {
      if (pos + 8 > buf.length) return null;
      fields.push({ f, w, rawTag: tag.raw, raw: buf.subarray(pos, pos + 8) });
      pos += 8;
    } else if (w === 2) {
      const len = readVarintBytes(buf, pos);
      if (!len || len.num < 0 || len.pos + len.num > buf.length) return null;
      fields.push({
        f,
        w,
        rawTag: tag.raw,
        v: buf.subarray(len.pos, len.pos + len.num),
      });
      pos = len.pos + len.num;
    } else if (w === 5) {
      if (pos + 4 > buf.length) return null;
      fields.push({ f, w, rawTag: tag.raw, raw: buf.subarray(pos, pos + 4) });
      pos += 4;
    } else {
      return null;
    }
  }
  return fields;
}

function encodeProto(fields) {
  const chunks = [];
  let total = 0;
  for (const fld of fields) {
    const tagBytes = fld.rawTag || encodeVarintNum(fld.f * 8 + fld.w);
    chunks.push(tagBytes);
    total += tagBytes.length;

    if (fld.w === 2) {
      const lenBytes = encodeVarintNum(fld.v.length);
      chunks.push(lenBytes, fld.v);
      total += lenBytes.length + fld.v.length;
    } else {
      chunks.push(fld.raw);
      total += fld.raw.length;
    }
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function getFieldNum(fields, fieldNumber) {
  const fld = fields.find((x) => x.f === fieldNumber && x.w === 0);
  return fld ? fld.num : null;
}

function getFieldStr(fields, fieldNumber) {
  const fld = fields.find((x) => x.f === fieldNumber && x.w === 2);
  return fld ? bytesToUtf8(fld.v) : "";
}

// ---------- 1. rpid 1000019: 开屏页 ----------
function cleanSplash1000019(payloadBytes) {
  if (!cfg.removeSplash) return null;
  const fields = parseProto(payloadBytes);
  if (!fields) return null;

  let modified = false;
  const out = [];
  for (const fld of fields) {
    // f3: 开屏页区块（移除其中的重复 f5 广告条目，保留区块头 f1..f4）
    if (fld.f === 3 && fld.w === 2) {
      const sub = parseProto(fld.v);
      if (sub) {
        const filtered = sub.filter((x) => !(x.f === 5 && x.w === 2));
        if (filtered.length !== sub.length) {
          fld.v = encodeProto(filtered);
          modified = true;
        }
      }
      out.push(fld);
      continue;
    }
    // f4 (附加广告数据) 与 f9 (fantasy.umetrip.com/bidding SDK 竞价配置) 直接移除
    if ((fld.f === 4 || fld.f === 9) && fld.w === 2) {
      modified = true;
      continue;
    }
    // f5: 开屏超时毫秒数（原 2500）置 0
    if (fld.f === 5 && fld.w === 0 && fld.num !== 0) {
      fld.num = 0;
      fld.raw = new Uint8Array([0]);
      modified = true;
    }
    out.push(fld);
  }

  if (!modified) return null;
  log("1000019: cleared splash screen items and bidding config");
  return encodeProto(out);
}

// ---------- 2. rpid 1000028: 启动全局配置 ----------
function cleanStartup1000028(payloadBytes) {
  if (!cfg.removeSplash) return null;
  const fields = parseProto(payloadBytes);
  if (!fields) return null;

  const f1 = fields.find((x) => x.f === 1 && x.w === 2);
  if (!f1) return null;

  let obj;
  try {
    obj = JSON.parse(bytesToUtf8(f1.v));
  } catch {
    return null;
  }

  let modified = false;
  for (const k of ["advertTimeout", "advertTotalTimeout", "advertImageTimeout"]) {
    if (k in obj && obj[k] !== "0") {
      obj[k] = "0";
      modified = true;
    }
  }

  if (!modified) return null;
  f1.v = utf8ToBytes(JSON.stringify(obj));
  log("1000028: zeroed splash advert timeouts");
  return encodeProto(fields);
}

// ---------- 3. rpid 1420002: 首页运营中心弹窗 ----------
function cleanPopup1420002(payloadBytes) {
  if (!cfg.removePopup) return null;
  const fields = parseProto(payloadBytes);
  if (!fields) return null;

  let modified = false;
  const out = [];
  for (const fld of fields) {
    // f1: 运营中心弹窗区块（清空 f5 弹窗条目，保留区块头）
    if (fld.f === 1 && fld.w === 2) {
      const sub = parseProto(fld.v);
      if (sub) {
        const filtered = sub.filter((x) => !(x.f === 5 && x.w === 2));
        if (filtered.length !== sub.length) {
          fld.v = encodeProto(filtered);
          modified = true;
        }
      }
      out.push(fld);
      continue;
    }
    // f2 / f3: 弹窗活动排期记录，同步移除
    if ((fld.f === 2 || fld.f === 3) && fld.w === 2) {
      modified = true;
      continue;
    }
    out.push(fld);
  }

  if (!modified) return null;
  log("1420002: cleared homepage operation popup");
  return encodeProto(out);
}

// ---------- 4. rpid 1000002: 首页探索 Tab ----------
function shouldDropHomeItem(itemBytes) {
  const itemFields = parseProto(itemBytes);
  const slotId = itemFields ? getFieldNum(itemFields, 3) : null;
  const rawText = bytesToUtf8(itemBytes);

  // 强制保留核心实用组件（搜索框、消息入口、主/子金刚位、发现目的地、本地服务、资质与规则）
  if (
    slotId === 1108 ||
    slotId === 1314 ||
    slotId === 111287 ||
    slotId === 111280 ||
    slotId === 111326 ||
    slotId === 111286 ||
    slotId === 111340
  ) {
    return null;
  }

  // 4.1 首页右上角礼包 / 里程积分兑换图标（保留消息入口 1314）
  if (cfg.removeTopGiftIcon) {
    if (
      slotId === 1077 ||
      (rawText.includes("首页右上角入口") &&
        /里程积分兑换|礼包|pointCenter|"department":"advert"/.test(rawText))
    ) {
      return "topGiftIcon";
    }
  }

  // 4.2 首页顶部广告 Banner（首页最新广告位）
  if (cfg.removeTopBanner) {
    if (
      slotId === 1009 ||
      rawText.includes("首页最新广告位") ||
      (rawText.includes('"department":"advert"') && rawText.includes('"serviceType":"1"'))
    ) {
      return "topBanner";
    }
  }

  // 4.3 首页下方优惠券横幅（新人券包 / 无行程首页底部条）
  if (cfg.removeBottomCoupon) {
    if (
      slotId === 1296 ||
      /新人券包|无行程首页底部条|CouponPackage|优惠券待领取/.test(rawText)
    ) {
      return "bottomCoupon";
    }
  }

  // 4.4 首页推广活动卡片（周年庆活动、航司政策一元惊喜等）
  if (cfg.removeHomePromoCards) {
    if (
      slotId === 111344 ||
      slotId === 1001 ||
      /周年庆活动|探索页卡片|探索页航司政策|一元惊喜/.test(rawText)
    ) {
      return "homePromoCard";
    }
  }

  return null;
}

function cleanHome1000002(payloadBytes) {
  if (
    !cfg.removeTopBanner &&
    !cfg.removeTopGiftIcon &&
    !cfg.removeBottomCoupon &&
    !cfg.removeHomePromoCards
  ) {
    return null;
  }
  const fields = parseProto(payloadBytes);
  if (!fields) return null;

  let modified = false;
  const removedTags = [];

  for (const fld of fields) {
    // f2: 首页探索tab页（内部重复 f5 为各个卡片/入口/横幅）
    if (fld.f === 2 && fld.w === 2) {
      const sec = parseProto(fld.v);
      if (!sec) continue;
      const newSec = [];
      let secChanged = false;
      for (const item of sec) {
        if (item.f === 5 && item.w === 2) {
          const reason = shouldDropHomeItem(item.v);
          if (reason) {
            removedTags.push(reason);
            secChanged = true;
            modified = true;
            continue;
          }
        }
        newSec.push(item);
      }
      if (secChanged) {
        fld.v = encodeProto(newSec);
      }
    }
  }

  if (!modified) return null;
  log(`1000002: removed [${removedTags.join(", ")}]`);
  return encodeProto(fields);
}

// ---------- 5. rpid 1900001: 营销红点（「领礼金」等）----------
function cleanRedDot1900001(payloadBytes) {
  if (!cfg.removeRedDotPromo) return null;
  const fields = parseProto(payloadBytes);
  if (!fields) return null;

  let removed = 0;
  const filtered = fields.filter((fld) => {
    if (fld.f === 1 && fld.w === 2) {
      const txt = bytesToUtf8(fld.v);
      if (/cashGiftBack|领礼金|会员轮播位/.test(txt)) {
        removed++;
        return false;
      }
    }
    return true;
  });

  if (removed === 0) return null;
  log(`1900001: removed ${removed} promo red-dot item(s)`);
  return encodeProto(filtered);
}

// ---------- 主入口 ----------
function main() {
  const rawBody = typeof $response !== "undefined" && $response && $response.body;
  if (!rawBody || typeof rawBody.byteLength !== "number" || rawBody.byteLength < 8) {
    return $done({});
  }
  const body =
    rawBody instanceof Uint8Array
      ? rawBody
      : new Uint8Array(rawBody.buffer, rawBody.byteOffset || 0, rawBody.byteLength);

  const top = parseProto(body);
  if (!top) return $done({});

  const rpid = getFieldStr(top, 5);
  if (!rpid) return $done({});

  const f7 = top.find((x) => x.f === 7 && x.w === 2);
  if (!f7) return $done({});

  const envBody = parseProto(f7.v);
  if (!envBody) return $done({});

  const f1 = envBody.find((x) => x.f === 1 && x.w === 2);
  if (!f1) return $done({});

  let nextPayload = null;
  if (rpid === "1000019") {
    nextPayload = cleanSplash1000019(f1.v);
  } else if (rpid === "1000028") {
    nextPayload = cleanStartup1000028(f1.v);
  } else if (rpid === "1420002") {
    nextPayload = cleanPopup1420002(f1.v);
  } else if (rpid === "1000002") {
    nextPayload = cleanHome1000002(f1.v);
  } else if (rpid === "1900001") {
    nextPayload = cleanRedDot1900001(f1.v);
  }

  if (!nextPayload) return $done({});

  f1.v = nextPayload;
  f7.v = encodeProto(envBody);
  const outBytes = encodeProto(top);
  return $done({ body: outBytes });
}

try {
  main();
} catch (err) {
  log(`error: ${err && err.message ? err.message : err}`);
  $done({});
}
