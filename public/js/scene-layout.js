/**
 * 场景页版式计算 - 仅用于 OBS 浏览器源
 *
 * 外框基准（1080p）：侧栏 80px、顶栏 45px，两者比例恰好为 16:9。
 * 在 16:9 画布上按同一比例缩放外框，剩余直播区域因此始终保持 16:9。
 */
(function (global) {
  "use strict";

  var DESIGN_HEIGHT = 1080;
  var SCALE_STEP = 0.2;
  var SIDEBAR_BASE = 80;
  var TITLEBAR_BASE = 45;

  function getViewportWidth() {
    return Math.max(1, Math.floor(global.innerWidth || DESIGN_HEIGHT * 16 / 9));
  }

  function getViewportHeight() {
    return Math.max(1, Math.floor(global.innerHeight || DESIGN_HEIGHT));
  }

  /**
   * 计算场景布局
   * @param {number} viewportWidth - 画布宽度（像素）
   * @param {number} viewportHeight - 画布高度（像素）
   * @returns {Object} 布局尺寸和直播区域坐标
   */
  function computeSceneLayout(viewportWidth, viewportHeight) {
    var width = Math.max(1, Math.floor(Number(viewportWidth) || 0));
    var height = Math.max(1, Math.floor(Number(viewportHeight) || 0));

    // 选择最接近高度比例的 0.2 步长缩放，保证外框与直播区域边缘都是整数像素
    var scaleSteps = Math.round(height / DESIGN_HEIGHT / SCALE_STEP);
    var scale = Math.round(scaleSteps * SCALE_STEP * 100) / 100;
    scale = Math.max(SCALE_STEP, scale);

    // 极端小尺寸下保证外框不会占满画布
    while (
      (SIDEBAR_BASE * scale >= width ||
        TITLEBAR_BASE * scale >= height) &&
      scale > SCALE_STEP
    ) {
      scale -= SCALE_STEP;
    }

    var sidebarWidth = Math.round(SIDEBAR_BASE * scale);
    var titlebarHeight = Math.round(TITLEBAR_BASE * scale);
    var availableWidth = width - sidebarWidth;
    var availableHeight = height - titlebarHeight;

    // 取可容纳的最大 16:9 整数矩形；16:9 画布下会正好填满剩余空间
    var unit = Math.max(
      0,
      Math.min(
        Math.floor(availableWidth / 16),
        Math.floor(availableHeight / 9),
      ),
    );
    var contentWidth = unit * 16;
    var contentHeight = unit * 9;

    return {
      width: width,
      height: height,
      scale: scale,
      sidebarWidth: sidebarWidth,
      titlebarHeight: titlebarHeight,
      content: {
        x: sidebarWidth + Math.floor((availableWidth - contentWidth) / 2),
        y: titlebarHeight + Math.floor((availableHeight - contentHeight) / 2),
        width: contentWidth,
        height: contentHeight,
      },
    };
  }

  /**
   * 把布局写入 CSS 变量和直播区域元素
   * @param {Object} layout - computeSceneLayout 的返回值
   * @param {Document} [doc] - 目标文档，默认当前页面
   * @returns {Object} 传入的布局
   */
  function applySceneLayout(layout, doc) {
    doc = doc || global.document;
    if (!doc || !doc.documentElement) return layout;

    var root = doc.documentElement;
    var content = layout.content;

    root.style.setProperty("--scene-scale", String(layout.scale));
    root.style.setProperty("--sidebar-w", layout.sidebarWidth + "px");
    root.style.setProperty("--titlebar-h", layout.titlebarHeight + "px");
    root.style.setProperty("--live-x", content.x + "px");
    root.style.setProperty("--live-y", content.y + "px");
    root.style.setProperty("--live-w", content.width + "px");
    root.style.setProperty("--live-h", content.height + "px");
    root.style.setProperty(
      "--scene-hairline",
      Math.max(1, Math.round(layout.scale)) + "px",
    );

    root.setAttribute(
      "data-scene-layout",
      content.width + "x" + content.height,
    );

    var liveArea = doc.getElementById("live-area");
    if (liveArea) {
      liveArea.setAttribute("data-x", String(content.x));
      liveArea.setAttribute("data-y", String(content.y));
      liveArea.setAttribute("data-width", String(content.width));
      liveArea.setAttribute("data-height", String(content.height));
    }

    return layout;
  }

  var currentLayout = null;
  var resizeFrame = 0;

  function render() {
    resizeFrame = 0;
    currentLayout = applySceneLayout(
      computeSceneLayout(getViewportWidth(), getViewportHeight()),
    );
  }

  function scheduleRender() {
    if (resizeFrame) return;
    if (typeof global.requestAnimationFrame === "function") {
      resizeFrame = global.requestAnimationFrame(render);
    } else {
      render();
    }
  }

  function mount() {
    render();

    global.addEventListener("resize", scheduleRender);
    if (global.visualViewport) {
      global.visualViewport.addEventListener("resize", scheduleRender);
    }

    if (typeof global.ResizeObserver === "function") {
      var root = global.document.documentElement;
      if (root) {
        var observer = new global.ResizeObserver(scheduleRender);
        observer.observe(root);
      }
    }
  }

  var api = {
    computeSceneLayout: computeSceneLayout,
    applySceneLayout: applySceneLayout,
    getCurrentLayout: function () {
      return currentLayout;
    },
    mount: mount,
    refresh: render,
  };

  global.SceneLayout = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (global.document) {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", mount);
    } else {
      mount();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
