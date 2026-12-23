/**
 * 场景页初始化 - 仅用于 OBS 浏览器源页面
 * 加载配置并应用到场景元素，不包含任何配置编辑功能
 */
(function () {
  "use strict";

  var log = ObsLog.scope("scene");
  const DEFAULT_CONFIG = {
    fontFamily:
      "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    themeColor: "#006eca",
    sidebarBgColor: "#1a1a1a",
    showSidebarGlow: true,
    showTitleBar: true,
    showFooterBar: true,
    showLogoIcon: true,
    showNavIcons: true,
    showBottomIcon: true,
    enableTitleBarFont: true,
    logoIcon: "",
    navIconsBlack: "",
    navActiveIndex: 0,
    bottomIcon: "",
    windowTitle: "OBS Windows 10 Background",
    windowTitleFont:
      "Segoe UI, 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    windowTitleFontSize: 20,
    titleBarMaximized: false,
    titleBarButtons: "&#xE921;,&#xE923;,&#xE8BB;",
    titleBarButtonVisibility: {
      minimize: true,
      maximize: true,
      close: true,
    },
  };

  function normalizeConfig(loaded) {
    const merged = Object.assign({}, DEFAULT_CONFIG, loaded);
    const visibilitySource =
      loaded && loaded.titleBarButtonVisibility
        ? loaded
        : {
            titleBarButtons:
              loaded && typeof loaded.titleBarButtons === "string"
                ? loaded.titleBarButtons
                : undefined,
          };
    merged.titleBarButtonVisibility =
      ConfigApplier.resolveTitleBarButtonVisibility(visibilitySource);
    merged.titleBarMaximized = merged.titleBarMaximized === true;
    var titleSize = Number(merged.windowTitleFontSize);
    merged.windowTitleFontSize =
      isFinite(titleSize) && titleSize > 0
        ? Math.min(32, Math.max(8, titleSize))
        : 20;
    var navActive = Number(merged.navActiveIndex);
    merged.navActiveIndex =
      merged.navActiveIndex !== null &&
      merged.navActiveIndex !== "" &&
      Number.isInteger(navActive) &&
      navActive >= 0
        ? navActive
        : -1;
    merged.widgets = WidgetUtils.normalizeWidgets(merged.widgets);
    return merged;
  }

  function getApiBaseUrl() {
    var hasWindow = typeof window !== "undefined" && window.location;
    var isHttp =
      hasWindow &&
      (window.location.protocol === "http:" ||
        window.location.protocol === "https:");
    return isHttp
      ? window.location.origin + "/api"
      : "http://localhost:18080/api";
  }

  async function loadConfig() {
    try {
      var apiBaseUrl = getApiBaseUrl();
      var response = await fetch(apiBaseUrl + "/config");
      if (!response.ok) throw new Error("HTTP " + response.status);
      var loaded = await response.json();
      return normalizeConfig(loaded);
    } catch (error) {
      log.warn("无法加载配置:", error.message);
      return null;
    }
  }

  function bindBottomIcon() {
    var bottomIconContainer = document.getElementById("bottom-icon-container");
    if (bottomIconContainer) {
      bottomIconContainer.addEventListener("click", function () {
        window.open(window.location.origin + "/config", "_blank");
      });
    }
  }

  var currentConfigJson = null;

  function applySceneConfig(config) {
    ConfigApplier.applyConfig(config);
    if (window.SceneWidgets) {
      window.SceneWidgets.setConfig(config.widgets);
    }
  }

  function isPreviewMode() {
    try {
      return (
        new URLSearchParams(window.location.search).get("preview") === "1"
      );
    } catch (error) {
      return /[?&]preview=1(?:&|$)/.test(window.location.search || "");
    }
  }

  var PREVIEW_BACKDROPS = {
    checker: {
      color: "#2a2a2a",
      image:
        "linear-gradient(45deg, #3d3d3d 25%, transparent 25%), linear-gradient(-45deg, #3d3d3d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #3d3d3d 75%), linear-gradient(-45deg, transparent 75%, #3d3d3d 75%)",
      size: "20px 20px",
      position: "0 0, 0 10px, 10px -10px, -10px 0",
    },
    black: { color: "#000000" },
    green: { color: "#00b140" },
    light: { color: "#e6e6e6" },
  };

  function applyPreviewBackdrop(name) {
    var backdrop = PREVIEW_BACKDROPS[name] || PREVIEW_BACKDROPS.checker;
    var root = document.documentElement;
    root.style.backgroundColor = backdrop.color;
    root.style.backgroundImage = backdrop.image || "none";
    root.style.backgroundSize = backdrop.size || "";
    root.style.backgroundPosition = backdrop.position || "";
  }

  /**
   * 预览模式：不轮询服务端、不响应场景内点击，仅接收配置页推送的草稿配置
   */
  function initPreviewMode() {
    currentConfigJson = null;
    applyPreviewBackdrop("checker");

    window.addEventListener("message", function (event) {
      if (event.origin !== window.location.origin) return;
      var data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "obs-preview-backdrop") {
        applyPreviewBackdrop(data.background);
        return;
      }

      if (data.type !== "obs-preview-config") return;

      var nextConfig = normalizeConfig(data.config);
      var nextJson = JSON.stringify(nextConfig);
      if (nextJson === currentConfigJson) return;
      currentConfigJson = nextJson;
      applySceneConfig(nextConfig);

      if (window.parent && window.parent !== window) {
        try {
          window.parent.postMessage(
            { type: "obs-preview-synced" },
            window.location.origin,
          );
        } catch (error) {
          // ignore
        }
      }
    });

    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage(
          { type: "obs-preview-ready" },
          window.location.origin,
        );
      } catch (error) {
        // ignore
      }
    }
  }

  function startConfigPolling() {
    setInterval(async function () {
      try {
        var newConfig = await loadConfig();
        if (!newConfig) return;
        var newJson = JSON.stringify(newConfig);
        if (newJson !== currentConfigJson) {
          currentConfigJson = newJson;
          applySceneConfig(newConfig);
          log.debug("配置已自动更新");
        }
      } catch (e) {
        // ignore polling errors
      }
    }, 5000);
  }

  async function init() {
    if (isPreviewMode()) {
      initPreviewMode();
      log.info("场景页已启动（预览模式）");
      return;
    }

    var config = await loadConfig();
    if (!config) {
      config = normalizeConfig(null);
    }
    currentConfigJson = JSON.stringify(config);
    applySceneConfig(config);
    bindBottomIcon();
    startConfigPolling();
    if (window.SceneWidgets) {
      window.SceneWidgets.onConfigUpdated = async function () {
        var nextConfig = await loadConfig();
        if (!nextConfig) return;
        var nextJson = JSON.stringify(nextConfig);
        if (nextJson === currentConfigJson) return;
        currentConfigJson = nextJson;
        applySceneConfig(nextConfig);
        log.debug("小组件配置已实时更新");
      };
    }
    log.info("场景页已启动");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
