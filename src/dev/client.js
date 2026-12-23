/**
 * 开发模式热重载客户端脚本
 * 由开发服务器通过 /__dev/reload.js 下发，仅在 --dev 模式下可用
 */
(function () {
  "use strict";

  if (!window.EventSource) {
    return;
  }

  // 预览 iframe 由父页面通过 postMessage 同步配置并随父页面刷新，
  // 不需要各自建立 SSE 长连接；否则会占用浏览器同源连接数，阻塞保存请求。
  try {
    if (
      window.self !== window.top &&
      new URLSearchParams(window.location.search).get("preview") === "1"
    ) {
      return;
    }
  } catch (error) {
    // 跨域 iframe 无法访问 window.top，按正常页面处理
  }

  var hadConnection = false;
  var reloadScheduled = false;

  /**
   * 整页刷新（去重）
   */
  function reloadPage() {
    if (reloadScheduled) {
      return;
    }
    reloadScheduled = true;
    window.location.reload();
  }

  /**
   * 热替换指定路径的样式表，保留页面状态
   * @param {string} path - 样式文件路径，如 /css/config.css
   */
  function hotSwapCss(path) {
    var links = Array.prototype.slice.call(
      document.querySelectorAll('link[rel="stylesheet"]'),
    );
    var target = null;

    for (var i = 0; i < links.length; i++) {
      try {
        var url = new URL(links[i].href, window.location.href);
        if (url.pathname === path || url.pathname.endsWith(path)) {
          target = links[i];
          break;
        }
      } catch (error) {
        // 忽略无法解析的 href
      }
    }

    if (!target || !target.parentNode) {
      reloadPage();
      return;
    }

    var next = target.cloneNode(false);
    var nextUrl;
    try {
      nextUrl = new URL(target.href, window.location.href);
    } catch (error) {
      reloadPage();
      return;
    }
    nextUrl.searchParams.set("__dev_reload", String(Date.now()));
    next.href = nextUrl.toString();

    var settled = false;
    var timer = null;

    function cleanup() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      next.removeEventListener("load", onLoad);
      next.removeEventListener("error", onError);
    }

    function onLoad() {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (next.parentNode && target.parentNode) {
        target.parentNode.replaceChild(next, target);
      }
    }

    function onError() {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (next.parentNode) {
        next.parentNode.removeChild(next);
      }
      reloadPage();
    }

    next.addEventListener("load", onLoad);
    next.addEventListener("error", onError);

    // 超时兜底：避免样式加载异常导致新旧样式都不生效
    timer = setTimeout(onError, 5000);

    // 插在旧样式之后，保证相同优先级下新样式覆盖旧样式
    target.parentNode.insertBefore(next, target.nextSibling);
  }

  function connect() {
    var source = new EventSource("/__dev/reload");

    source.addEventListener("open", function () {
      if (hadConnection) {
        // 服务器重启（如后端代码变更）后重新连接成功，刷新页面
        reloadPage();
        return;
      }
      hadConnection = true;
    });

    source.addEventListener("css", function (event) {
      var data = {};
      try {
        data = JSON.parse(event.data || "{}");
      } catch (error) {
        data = {};
      }
      if (data.path) {
        hotSwapCss(data.path);
      } else {
        reloadPage();
      }
    });

    source.addEventListener("reload", function () {
      reloadPage();
    });

    // 连接断开时 EventSource 会自动重连，无需手动处理
  }

  connect();
})();
