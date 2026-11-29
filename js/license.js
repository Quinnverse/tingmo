/* ============================================================
   license.js · 纯前端离线激活（cloze / tingmo 共用）  v3
   ------------------------------------------------------------
   v3 改动（对应 R1 商业化调整）：
   1. 签名里只写「有效天数」，到期时间 = 激活那一刻 + 天数（页面承诺：从激活当天算）。
   2. 同一张码在同一设备重复粘贴不会延长有效期（按订单 issued 去重）。
   3. 记录 lastSeen，系统时间被往回调超过 6 小时 → 判定异常，按过期处理。
   4. 只卖 Pro（sku 仍保留 a/b/c 位，当前只用 a；b/c 上线后无需改前端）。
   ------------------------------------------------------------
   用法：
     <script src="/js/license.js"></script>
     QVPro.has('cloze','unlimited')
     QVPro.tier('cloze')                 // 'a' | 'b' | 'c' | null
     QVPro.exp('cloze')                  // Unix 秒，null=未激活
     await QVPro.activate(code,'cloze')  // {ok, sku, tier, days, exp, order, reason}
   ============================================================ */
(function (root) {
  'use strict';

  var PUB_KEY_B64U = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEnYy08TiWvktBxmMFz75UlqokPqv13wL1oGBabDM668-dvPbW7ShzoobeH2xGhaw64NzQ06ZAPJ25jLsAyX21dQ';
  var STORE_KEY = 'qv_pro_v3';
  var CLOCK_KEY = 'qv_last_seen';
  var VER = 'QVP1';
  var SKEW_LIMIT = 6 * 3600; // 秒：本地时间往回拨超过 6 小时视为异常

  // sku → 解锁的功能（b/c 留给后续，前端不用再改）
  var MATRIX = {
    'cloze-a': ['unlimited'],
    'cloze-b': ['rules', 'export', 'archive'],
    'cloze-c': ['unlimited', 'rules', 'export', 'archive'],
    'tingmo-a': ['unlimited'],
    'tingmo-b': ['export', 'archive', 'playlist'],
    'tingmo-c': ['unlimited', 'export', 'archive', 'playlist'],
  };

  function b64uDecode(str) {
    var s = str.replace(/-/g, '+').replace(/_/g, '/');
    var pad = '='.repeat((4 - (s.length % 4)) % 4);
    var bin = atob(s + pad);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  var keyPromise = null;
  function getKey() {
    if (!keyPromise) {
      keyPromise = crypto.subtle.importKey(
        'spki', b64uDecode(PUB_KEY_B64U),
        { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']
      );
    }
    return keyPromise;
  }

  /* ---------- 系统时间防回拨 ---------- */
  function clockOk() {
    var now = Math.floor(Date.now() / 1000);
    var seen = 0;
    try { seen = Number(localStorage.getItem(CLOCK_KEY) || 0); } catch (e) { seen = 0; }
    if (seen && now < seen - SKEW_LIMIT) return false;
    if (!seen || now > seen + 60) {
      try { localStorage.setItem(CLOCK_KEY, String(now)); } catch (e) {}
    }
    return true;
  }

  async function verify(code) {
    code = String(code || '').trim().replace(/\s+/g, '');
    var parts = code.split('.');
    if (parts.length !== 3 || parts[0] !== VER) return { ok: false, reason: '格式不对' };
    var payloadBytes, sigBytes;
    try {
      payloadBytes = b64uDecode(parts[1]);
      sigBytes = b64uDecode(parts[2]);
    } catch (e) { return { ok: false, reason: '编码损坏' }; }

    var ok = false;
    try {
      ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' },
        await getKey(), sigBytes, payloadBytes);
    } catch (e) {
      return { ok: false, reason: '浏览器不支持验签（请用 Chrome / Edge / Safari 14+）' };
    }
    if (!ok) return { ok: false, reason: '激活码无效' };

    var f = new TextDecoder().decode(payloadBytes).split('|');
    var res = { ok: true, sku: f[0], days: Number(f[1] || 0), order: f[2] || '', issued: Number(f[3] || 0) };
    if (!MATRIX[res.sku]) { res.ok = false; res.reason = '激活码对应的套餐已下线'; return res; }
    if (!res.days) { res.ok = false; res.reason = '激活码未包含有效期'; return res; }
    return res;
  }

  function readAll() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (e) { return {}; }
  }
  function writeAll(all) { localStorage.setItem(STORE_KEY, JSON.stringify(all)); }

  function active(site) {
    var all = readAll();
    for (var k in all) if (all[k] && all[k].site === site) return all[k];
    return null;
  }

  var QVPro = {
    verify: verify,

    tier: function (site) {
      var rec = active(site);
      if (!rec || !clockOk()) return null;
      if (rec.exp > 0 && Date.now() / 1000 > rec.exp) return null;
      return rec.tier;
    },

    has: function (site, feature) {
      var rec = active(site);
      if (!rec || !clockOk()) return false;
      if (rec.exp > 0 && Date.now() / 1000 > rec.exp) return false;
      var list = MATRIX[site + '-' + rec.tier] || [];
      return list.indexOf(feature) !== -1;
    },

    exp: function (site) {
      var rec = active(site);
      if (!rec) return null;
      return rec.exp;
    },

    /** 是否处于「未激活 / 到期 / 时间异常」 */
    state: function (site) {
      var rec = active(site);
      if (!rec) return 'free';
      if (!clockOk()) return 'clock';
      if (rec.exp > 0 && Date.now() / 1000 > rec.exp) return 'expired';
      return 'pro';
    },

    activate: async function (code, expectedSite) {
      var res = await verify(code);
      if (!res.ok) return res;
      var site = res.sku.split('-')[0];
      if (expectedSite && site !== expectedSite) {
        return { ok: false, reason: '这是「' + site + '」的激活码，本站用不了' };
      }

      var all = readAll();
      var existing = null;
      for (var k in all) {
        if (all[k] && all[k].issued === res.issued && all[k].order === res.order) existing = all[k];
      }
      if (existing) {
        // 同一张码重复粘贴：不延长，直接回显原到期时间
        return { ok: true, sku: existing.sku, tier: existing.tier, days: existing.days,
                 exp: existing.exp, order: existing.order, site: site, already: true };
      }

      var now = Math.floor(Date.now() / 1000);
      var exp = now + res.days * 86400;
      var rec = { site: site, tier: res.sku.split('-')[1], days: res.days, exp: exp,
                  order: res.order, issued: res.issued, activatedAt: now };
      all[res.sku] = rec;
      writeAll(all);
      try { localStorage.setItem(CLOCK_KEY, String(now)); } catch (e) {}
      res.site = site;
      res.tier = rec.tier;
      res.exp = exp;
      return res;
    },

    deactivate: function (site) {
      var all = readAll(), keep = {};
      for (var k in all) if (all[k].site !== site) keep[k] = all[k];
      writeAll(keep);
    },
  };

  root.QVPro = QVPro;
})(window);
