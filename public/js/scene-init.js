/**
 * 场景页初始化 - 仅用于 OBS 浏览器源页面
 * 加载配置并应用到场景元素，不包含任何配置编辑功能
 */
(function () {
  "use strict";

  var log = ObsLog.scope("scene");
  const DEFAULT_CONFIG = {
    fontFamily:
      "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    themeColor: "#006eca",
    sidebarBgColor: "#1a1a1a",
    showSidebarGlow: true,
    showTitleBar: true,
    showFooterBar: false,
    showLogoIcon: true,
    showNavIcons: true,
    showBottomIcon: true,
    enableTitleBarFont: true,
    logoIcon: "",
    navIconsBlack: "&#xE7FC;,&#xE790;,&#xF1AD;",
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
    if (
      loaded &&
      loaded.globalWidgets &&
      typeof loaded.globalWidgets === "object"
    ) {
      merged.widgets = WidgetUtils.resolveWidgets(
        loaded.widgets,
        loaded.globalWidgets,
      );
      delete merged.globalWidgets;
    } else {
      merged.widgets = WidgetUtils.normalizeWidgets(merged.widgets);
    }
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
      var response = await fetch(
        apiBaseUrl + "/config?applied=1&t=" + Date.now(),
        {
          cache: "no-store",
        },
      );
      if (!response.ok) throw new Error("HTTP " + response.status);
      var loaded = await response.json();
      if (response.headers && typeof response.headers.get === "function") {
        var profileId = response.headers.get("X-Profile-Id");
        if (profileId) currentProfileId = profileId;
      }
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
  var configRefreshPromise = null;
  var configRefreshQueued = false;
  var eventSource = null;
  var hasOpenedEventStream = false;
  var previewMode = false;
  var currentProfileId = "";
  var lastPreviewProfileId = null;

  function applyPreviewOverlapHighlights(widgets) {
    if (!previewMode || !window.WidgetUtils) return;
    var conflicts = window.WidgetUtils.getOverlapConflicts(widgets);
    var roots = {
      todo: "widget-todo",
      nowPlaying: "widget-now-playing",
      danmaku: "widget-danmaku",
      statusCards: "widget-status-cards",
      oopz: "widget-oopz",
    };
    Object.keys(roots).forEach(function (id) {
      var element = document.getElementById(roots[id]);
      if (!element) return;
      element.classList.toggle(
        "is-preview-overlap",
        !!(conflicts[id] && conflicts[id].length > 0),
      );
    });
  }

  function applySceneConfig(config) {
    ConfigApplier.applyConfig(config);
    if (window.SceneWidgets) {
      window.SceneWidgets.setConfig(config.widgets);
    }
    if (window.SceneDanmaku) {
      window.SceneDanmaku.setConfig(config.widgets, {
        profileId: currentProfileId,
      });
    }
    applyPreviewOverlapHighlights(config.widgets);
  }

  function applyConfigIfChanged(nextConfig, reason) {
    if (!nextConfig) return false;
    var nextJson = JSON.stringify(nextConfig);
    if (nextJson === currentConfigJson) return false;
    currentConfigJson = nextJson;
    applySceneConfig(nextConfig);
    log.debug(reason + "，配置已更新");
    return true;
  }

  function refreshSceneConfig(reason) {
    if (configRefreshPromise) {
      configRefreshQueued = true;
      return configRefreshPromise;
    }

    configRefreshPromise = (async function () {
      try {
        do {
          configRefreshQueued = false;
          var nextConfig = await loadConfig();
          applyConfigIfChanged(nextConfig, reason);
        } while (configRefreshQueued);
      } catch (error) {
        log.warn("刷新配置失败:", error.message);
      } finally {
        configRefreshPromise = null;
      }
    })();

    return configRefreshPromise;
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
   * 预览模式：不轮询服务端配置、不响应场景内点击，仅接收配置页推送的草稿配置；
   * 事件流只用于接收 Now Playing 状态。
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

      if (typeof data.profileId === "string" && data.profileId) {
        currentProfileId = data.profileId;
      }
      var nextConfig = normalizeConfig(data.config);
      var nextJson = JSON.stringify(nextConfig);
      if (nextJson === currentConfigJson && data.profileId === lastPreviewProfileId) {
        return;
      }
      lastPreviewProfileId = data.profileId;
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

  function notifyWidgetsStreamConnected(connected) {
    if (
      !window.SceneWidgets ||
      typeof window.SceneWidgets.setEventStreamConnected !== "function"
    ) {
      return;
    }
    window.SceneWidgets.setEventStreamConnected(connected);
  }

  function connectEventStream() {
    if (typeof window.EventSource !== "function") return;

    try {
      var source = new window.EventSource(
        getApiBaseUrl() + "/widgets/events",
      );
      eventSource = source;

      source.addEventListener("open", function () {
        if (eventSource !== source) return;
        notifyWidgetsStreamConnected(true);
        if (hasOpenedEventStream) {
          log.debug("事件流已重新连接");
          if (!previewMode) refreshSceneConfig("事件流重连");
        } else {
          hasOpenedEventStream = true;
          log.debug("事件流已连接");
        }
      });

      source.addEventListener("error", function () {
        if (eventSource !== source) return;
        notifyWidgetsStreamConnected(false);
        log.debug("事件流连接中断，等待自动重连");
      });

      source.addEventListener("config-updated", function () {
        if (previewMode) return;
        refreshSceneConfig("事件流");
      });

      source.addEventListener("now-playing", function (event) {
        if (
          !window.SceneWidgets ||
          typeof window.SceneWidgets.handleNowPlayingState !== "function"
        ) {
          return;
        }
        try {
          window.SceneWidgets.handleNowPlayingState(JSON.parse(event.data));
        } catch (error) {
          // ignore malformed event
        }
      });

      source.addEventListener("oopz-state", function (event) {
        if (
          !window.SceneWidgets ||
          typeof window.SceneWidgets.handleOopzState !== "function"
        ) {
          return;
        }
        try {
          window.SceneWidgets.handleOopzState(JSON.parse(event.data));
        } catch (error) {
          // ignore malformed event
        }
      });

      source.addEventListener("oopz-toast", function (event) {
        if (
          !window.SceneWidgets ||
          typeof window.SceneWidgets.handleOopzToast !== "function"
        ) {
          return;
        }
        try {
          window.SceneWidgets.handleOopzToast(JSON.parse(event.data));
        } catch (error) {
          // ignore malformed event
        }
      });

      source.addEventListener("danmaku-message", function (event) {
        if (previewMode) return;
        if (
          !window.SceneDanmaku ||
          typeof window.SceneDanmaku.handleMessage !== "function"
        ) {
          return;
        }
        try {
          window.SceneDanmaku.handleMessage(JSON.parse(event.data));
        } catch (error) {
          // ignore malformed event
        }
      });

      source.addEventListener("danmaku-history", function (event) {
        if (previewMode) return;
        if (
          !window.SceneDanmaku ||
          typeof window.SceneDanmaku.handleHistory !== "function"
        ) {
          return;
        }
        try {
          window.SceneDanmaku.handleHistory(JSON.parse(event.data));
        } catch (error) {
          // ignore malformed event
        }
      });
    } catch (error) {
      log.warn("事件流连接失败，将使用轮询:", error.message);
      eventSource = null;
    }
  }

  function startConfigPolling() {
    setInterval(function () {
      if (eventSource && eventSource.readyState === 1) return;
      refreshSceneConfig("轮询");
    }, 5000);
  }

  async function init() {
    previewMode = isPreviewMode();
    if (previewMode) {
      initPreviewMode();
      connectEventStream();
      log.info("场景页已启动（预览模式）");
      return;
    }

    var config = await loadConfig();
    if (!config) {
      config = normalizeConfig(null);
    }
    applyConfigIfChanged(config, "启动");
    bindBottomIcon();
    startConfigPolling();
    connectEventStream();
    log.info("场景页已启动");
  }

  window.addEventListener("pagehide", function () {
    if (!eventSource) return;
    eventSource.close();
    eventSource = null;
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
