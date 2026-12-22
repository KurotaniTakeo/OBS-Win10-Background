/**
 * 场景页初始化 - 仅用于 OBS 浏览器源页面
 * 加载配置并应用到场景元素，不包含任何配置编辑功能
 */
(function () {
  "use strict";

  const DEFAULT_CONFIG = {
    fontFamily:
      "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    themeColor: "#006eca",
    sidebarBgColor: "#1a1a1a",
    showTitleBar: true,
    showFooterBar: true,
    showLogoIcon: true,
    showNavIcons: true,
    showBottomIcon: true,
    enableTitleBarFont: true,
    logoIcon: "",
    navIconsBlack: "",
    bottomIcon: "",
    windowTitle: "OBS Windows 10 Background",
    windowTitleFont:
      "Segoe UI, -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    windowTitleFontSize: 14,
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
      console.warn("⚠️ 无法加载配置，使用默认配置:", error.message);
      return normalizeConfig(null);
    }
  }

  function bindBottomIcon() {
    var bottomIconContainer = document.getElementById("bottom-icon-container");
    if (bottomIconContainer) {
      bottomIconContainer.addEventListener("click", function () {
        var port =
          window.location.port ||
          (window.location.protocol === "https:" ? "443" : "80");
        window.open("http://localhost:" + port + "/config", "_blank");
      });
    }
  }

  var currentConfigJson = null;

  function startConfigPolling() {
    setInterval(async function () {
      try {
        var newConfig = await loadConfig();
        var newJson = JSON.stringify(newConfig);
        if (newJson !== currentConfigJson) {
          currentConfigJson = newJson;
          ConfigApplier.applyConfig(newConfig);
          console.log("🔄 配置已自动更新");
        }
      } catch (e) {
        // ignore polling errors
      }
    }, 5000);
  }

  async function init() {
    var config = await loadConfig();
    currentConfigJson = JSON.stringify(config);
    ConfigApplier.applyConfig(config);
    bindBottomIcon();
    startConfigPolling();
    console.log("🎬 OBS 场景页已启动");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
