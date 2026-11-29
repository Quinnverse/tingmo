/* ============================================================
   license.js · 纯前端离线激活（cloze / tingmo 共用）  v2
   ------------------------------------------------------------
   变化（v2）：从「终身整站」改成「按功能包 + 按周期（7/30/365 天）」。
   sku 形如 cloze-a / cloze-b / cloze-c / tingmo-a / tingmo-b / tingmo-c，
   到期时间写在签名里，到期后自动失效，不需要服务器。
   ------------------------------------------------------------
   用法：
     <script src="/js/license.js"></script>
     QVPro.has('cloze','export')        // 该功能是否可用
     QVPro.tier('cloze')                // 'a' | 'b' | 'c' | null
     QVPro.exp('cloze')                 // Unix 秒，null=未激活
     await QVPro.activate(code,'cloze') // 输入框提交，返回 {ok, sku, tier, exp, reason}
   ============================================================ */
(function (root) {
  'use strict';

  // ← node keygen.mjs init 打印的公钥
  var PUB_KEY_B64U = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEnYy08TiWvktBxmMFz75UlqokPqv13wL1oGBabDM668-dvPbW7ShzoobeH2xGhaw64NzQ06ZAPJ25jLsAyX21dQ';
  var STORE_KEY = 'qv_pro_v2';
  var VER = 'QVP1';

  // 功能矩阵：sku → 该套餐解锁的功能名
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
    var res = { ok: true, sku: f[0], exp: Number(f[1] || 0), order: f[2] || '', issued: Number(f[3] || 0) };
    if (!MATRIX[res.sku]) { res.ok = false; res.reason = '激活码对应的套餐已下线'; return res; }
    if (res.exp > 0 && Date.now() / 1000 > res.exp) {
      res.ok = false;
      res.reason = '已到期（' + new Date(res.exp * 1000).toLocaleDateString('zh-CN') + '）';
      return res;
    }
    return res;
  }

  function readAll() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (e) { return {}; }
  }
  function writeAll(all) { localStorage.setItem(STORE_KEY, JSON.stringify(all)); }

  function active(site) {
    var all = readAll();
    for (var sku in all) {
      if (all[sku] && all[sku].site === site) return all[sku];
    }
    return null;
  }

  var QVPro = {
    verify: verify,

    /** 当前站点生效的套餐 tier：'a' | 'b' | 'c' | null */
    tier: function (site) {
      var rec = active(site);
      if (!rec) return null;
      if (rec.exp > 0 && Date.now() / 1000 > rec.exp) return null;
      return rec.tier;
    },

    /** 功能是否可用，例如 has('cloze','export') */
    has: function (site, feature) {
      var rec = active(site);
      if (!rec) return false;
      if (rec.exp > 0 && Date.now() / 1000 > rec.exp) return false;
      var list = MATRIX[site + '-' + rec.tier] || [];
      return list.indexOf(feature) !== -1;
    },

    exp: function (site) {
      var rec = active(site);
      return rec ? rec.exp : null;
    },

    /** 激活。expectedSite 防止把另一站的码粘进来 */
    activate: async function (code, expectedSite) {
      var res = await verify(code);
      if (!res.ok) return res;
      var site = res.sku.split('-')[0];
      if (expectedSite && site !== expectedSite) {
        return { ok: false, reason: '这是「' + site + '」的激活码，本站用不了' };
      }
      var all = readAll();
      all[res.sku] = { site: site, tier: res.sku.split('-')[1], exp: res.exp, order: res.order, issued: res.issued, at: Date.now() };
      writeAll(all);
      res.site = site;
      res.tier = res.sku.split('-')[1];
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
