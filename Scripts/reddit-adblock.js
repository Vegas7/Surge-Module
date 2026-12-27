/**
 * Reddit AdBlock for Surge (iOS / macOS)
 *
 * Handles both standard GraphQL JSON responses (AdaptivePDPFull, AdaptivePDPTruncated,
 * Subreddit/Popular/Search feeds) and GraphQL @defer multipart/mixed streaming responses
 * (HomeFeedWithDefer on Reddit iOS 2026+).
 *
 * Optional $argument:
 *   unblockNsfw=true  - Also clear NSFW blocking flags (default: false)
 *   debug=true        - Log removed ad counts to Surge script log (default: false)
 */

(function () {
  const body = typeof $response !== 'undefined' ? $response.body : null;
  if (!body || typeof body !== 'string') {
    return $done({});
  }

  const args = parseArgs(typeof $argument === 'string' ? $argument : '');
  const unblockNsfw = args.unblockNsfw === 'true' || args.unblockNsfw === '1';
  const debug = args.debug === 'true' || args.debug === '1';

  const AD_TYPENAMES = new Set([
    'AdPost',
    'ConversationAdFeedUnit',
    'AdFeedUnit',
    'CommentAdFeedUnit',
    'SearchAdFeedUnit',
    'CarouselAdFeedUnit',
    'PromotedPost',
    'PromotedFeedUnit',
    'SponsoredPost',
    'SponsoredFeedUnit',
  ]);

  const AD_TYPENAME_RE = /^(?:Ad[A-Z]|.*AdFeedUnit|.*Promoted(?:Post|FeedUnit)|.*Sponsored(?:Post|FeedUnit))$/;

  function parseArgs(raw) {
    const out = {};
    if (!raw) return out;
    raw.split('&').forEach((pair) => {
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        out[k] = v;
      }
    });
    return out;
  }

  function mightContainTarget(text) {
    if (
      text.includes('adPayload') ||
      text.includes('AdMetadataCell') ||
      text.includes('ConversationAdFeedUnit') ||
      text.includes('"AdPost"') ||
      text.includes('AdFeedUnit') ||
      text.includes('commentsPageAds') ||
      text.includes('"isAdPost":true') ||
      text.includes('"isPromoted":true') ||
      text.includes('"isSponsored":true') ||
      text.includes('PromotedPost') ||
      text.includes('SponsoredPost')
    ) {
      return true;
    }
    if (
      unblockNsfw &&
      (text.includes('"isNsfw":true') ||
        text.includes('"isNsfwMediaBlocked":true') ||
        text.includes('"isNsfwContentShown":false'))
    ) {
      return true;
    }
    return false;
  }

  function isAdNode(node) {
    if (!node || typeof node !== 'object') return false;

    const tn = node.__typename;
    if (typeof tn === 'string' && (AD_TYPENAMES.has(tn) || AD_TYPENAME_RE.test(tn))) {
      return true;
    }

    if (node.isAdPost === true || node.isPromoted === true || node.isSponsored === true) {
      return true;
    }

    if (node.adPayload && typeof node.adPayload === 'object') {
      return true;
    }

    if (
      node.ad &&
      typeof node.ad === 'object' &&
      (node.ad.__typename === 'AdPost' ||
        Array.isArray(node.ad.adEvents) ||
        (node.ad.adPayload && typeof node.ad.adPayload === 'object'))
    ) {
      return true;
    }

    if (Array.isArray(node.cells)) {
      for (let i = 0; i < node.cells.length; i++) {
        const cell = node.cells[i];
        if (
          cell &&
          typeof cell === 'object' &&
          (cell.__typename === 'AdMetadataCell' || cell.isAdPost === true)
        ) {
          return true;
        }
      }
    }

    return false;
  }

  function isAdArrayItem(item) {
    if (!item || typeof item !== 'object') return false;
    if (isAdNode(item)) return true;
    if (item.node && typeof item.node === 'object' && isAdNode(item.node)) return true;
    return false;
  }

  function cleanTree(val) {
    if (!val || typeof val !== 'object') return 0;
    let changes = 0;

    if (Array.isArray(val)) {
      let writeIdx = 0;
      for (let i = 0; i < val.length; i++) {
        const item = val[i];
        if (isAdArrayItem(item)) {
          changes++;
          continue;
        }
        changes += cleanTree(item);
        val[writeIdx++] = item;
      }
      if (writeIdx !== val.length) {
        val.length = writeIdx;
      }
      return changes;
    }

    if (Array.isArray(val.commentsPageAds) && val.commentsPageAds.length > 0) {
      changes += val.commentsPageAds.length;
      val.commentsPageAds = [];
    }

    if (unblockNsfw) {
      if (val.isNsfw === true) {
        val.isNsfw = false;
        changes++;
      }
      if (val.isNsfwMediaBlocked === true) {
        val.isNsfwMediaBlocked = false;
        changes++;
      }
      if (val.isNsfwContentShown === false) {
        val.isNsfwContentShown = true;
        changes++;
      }
    }

    const keys = Object.keys(val);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k === 'commentsPageAds') continue;
      const child = val[k];
      if (child && typeof child === 'object') {
        changes += cleanTree(child);
      }
    }

    return changes;
  }

  function detectBoundary(text, headers) {
    if (headers && typeof headers === 'object') {
      const ctKey = Object.keys(headers).find((k) => k.toLowerCase() === 'content-type');
      const ct = ctKey ? String(headers[ctKey]) : '';
      const m = ct.match(/multipart\/mixed[\s\S]*?boundary="?([^";\s]+)"?/i);
      if (m) return m[1];
    }
    if (text.startsWith('--')) {
      const m = text.match(/^--([^\r\n]+)\r?\n/);
      if (m) return m[1];
    }
    return null;
  }

  function processMultipart(text, boundary) {
    const marker = '--' + boundary;
    const parts = text.split(marker);
    let totalChanges = 0;

    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      if (part.startsWith('--')) continue;

      const sepMatch = part.match(/\r?\n\r?\n/);
      if (!sepMatch) continue;

      const headerEnd = sepMatch.index + sepMatch[0].length;
      const headersPart = part.slice(0, headerEnd);
      const rest = part.slice(headerEnd);

      const trailMatch = rest.match(/(\r?\n)$/);
      const trail = trailMatch ? trailMatch[1] : '';
      const rawJson = trail ? rest.slice(0, -trail.length) : rest;
      const trimmed = rawJson.trim();

      if ((!trimmed.startsWith('{') && !trimmed.startsWith('[')) || !mightContainTarget(trimmed)) {
        continue;
      }

      try {
        const parsed = JSON.parse(trimmed);
        const changes = cleanTree(parsed);
        if (changes > 0) {
          parts[i] = headersPart + JSON.stringify(parsed) + trail;
          totalChanges += changes;
        }
      } catch (e) {
        if (debug) console.log('[RedditAdBlock] multipart JSON parse error: ' + e.message);
      }
    }

    return { body: totalChanges > 0 ? parts.join(marker) : null, changes: totalChanges };
  }

  function processSingleJson(text) {
    if (!mightContainTarget(text)) {
      return { body: null, changes: 0 };
    }
    try {
      const parsed = JSON.parse(text);
      const changes = cleanTree(parsed);
      return { body: changes > 0 ? JSON.stringify(parsed) : null, changes };
    } catch (e) {
      if (debug) console.log('[RedditAdBlock] JSON parse error: ' + e.message);
      return { body: null, changes: 0 };
    }
  }

  // Fast exit when nothing relevant exists in the response body
  if (!mightContainTarget(body)) {
    return $done({});
  }

  const headers = typeof $response !== 'undefined' ? $response.headers : null;
  const boundary = detectBoundary(body, headers);
  const result = boundary ? processMultipart(body, boundary) : processSingleJson(body);

  if (result.body !== null) {
    if (debug) {
      console.log(
        '[RedditAdBlock] cleaned ' +
          result.changes +
          ' item(s) (' +
          (boundary ? 'multipart:' + boundary : 'json') +
          ')'
      );
    }
    return $done({ body: result.body });
  }

  return $done({});
})();
