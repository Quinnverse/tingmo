/* Quinnverse 站内事件埋点 v2
 * 用法：三站页面 </body> 前加一行
 *   <script src="/js/qv-analytics.js" defer></script>
 * 元素上加属性即可：
 *   <a class="btn" href="..." data-qv="demo_start" data-product="jobos">
 * 事件名只用白名单里的，别自创。
 * v2 新增：AI 转介识别（ai_ref 参数，需在 GA4 注册为自定义维度）、site 参数。
 */
(function () {
  var ID = "G-24JCEKJNNN";
  if (!ID || ID.indexOf("XXXX") > -1) return;
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") return;

  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
  document.head.appendChild(s);

  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag("js", new Date());

  var host = location.hostname;
  var site = host.indexOf("jobs.") === 0 ? "jobos"
    : host.indexOf("clozerecitation") === 0 ? "cloze"
    : host.indexOf("tingmo") === 0 ? "tingmo"
    : host === "quinnverse.tech" || host === "www.quinnverse.tech" ? "studio"
    : "other";

  var AI = [
    ["chatgpt.com", "chatgpt"], ["chat.openai.com", "chatgpt"], ["openai.com", "chatgpt"],
    ["perplexity.ai", "perplexity"],
    ["gemini.google.com", "gemini"], ["bard.google.com", "gemini"],
    ["claude.ai", "claude"],
    ["copilot.microsoft.com", "copilot"],
    ["you.com", "you"], ["phind.com", "phind"], ["deepseek.com", "deepseek"],
    ["kimi.moonshot.cn", "kimi"], ["doubao.com", "doubao"], ["tongyi.aliyun.com", "qwen"],
    ["grok.com", "grok"], ["metaso.cn", "metaso"]
  ];
  var ref = document.referrer || "";
  var aiRef = "";
  for (var i = 0; i < AI.length; i++) {
    if (ref.indexOf(AI[i][0]) > -1) { aiRef = AI[i][1]; break; }
  }

  var cfg = { anonymize_ip: true, site: site };
  if (aiRef) cfg.ai_ref = aiRef;
  gtag("config", ID, cfg);

  var ALLOWED = {
    demo_start: 1,
    demo_complete: 1,
    tool_open: 1,
    first_import: 1,
    extension_install: 1,
    pricing_view: 1,
    checkout_start: 1,
    purchase: 1,
    // R1 商业化漏斗
    product_visit: 1,
    first_task_completed: 1,
    quota_reached: 1,
    pro_view: 1,
    plan_selected: 1,
    payment_started: 1,
    payment_confirmed: 1,
    activation_success: 1,
    return_d7: 1
  };

  function send(name, params) {
    if (!ALLOWED[name]) return;
    var p = { page_path: location.pathname, site: site };
    if (aiRef) p.ai_ref = aiRef;
    if (params) for (var k in params) if (params[k]) p[k] = params[k];
    gtag("event", name, p);
  }
  window.qvTrack = send;

  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-qv]") : null;
    if (!el) return;
    send(el.getAttribute("data-qv"), { product: el.getAttribute("data-product") || "" });
  }, true);

  function pageEvent() {
    var pe = document.body && document.body.getAttribute("data-qv-page");
    if (pe) send(pe, {});
  }

  function autoScan() {
    var links = document.querySelectorAll("a[href]");
    for (var j = 0; j < links.length; j++) {
      var a = links[j];
      if (a.getAttribute("data-qv")) continue;
      var href = a.getAttribute("href") || "";
      if (/chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(href)) {
        a.setAttribute("data-qv", "extension_install");
      } else if (/\/checkout/.test(href)) {
        a.setAttribute("data-qv", "checkout_start");
      }
    }
  }

  function retention() {
    try {
      var now = Date.now();
      var first = Number(localStorage.getItem('qv_first_at') || 0);
      if (!first) { localStorage.setItem('qv_first_at', String(now)); return; }
      var days = Math.floor((now - first) / 86400000);
      if (days >= 7 && !localStorage.getItem('qv_d7_sent')) {
        localStorage.setItem('qv_d7_sent', '1');
        send('return_d7', { days: days });
      }
    } catch (e) {}
  }

  function boot() { pageEvent(); autoScan(); retention(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  if (aiRef) {
    try {
      var flag = "qv_ai_" + aiRef;
      if (!sessionStorage.getItem(flag)) {
        sessionStorage.setItem(flag, "1");
      }
    } catch (err) {}
  }
})();
