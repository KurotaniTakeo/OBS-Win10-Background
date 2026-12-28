/**
 * 配置应用和UI渲染 - 处理配置的应用和UI更新
 */
const applierLog = ObsLog.scope("applier");

class ConfigApplier {
  static _decodeHtmlEntity(str) {
    if (!str) return str;
    const match = str.match(/^&#x([0-9A-Fa-f]+);$/);
    if (match) {
      return String.fromCodePoint(parseInt(match[1], 16));
    }
    return str;
  }

  /**
   * 应用配置
   * @param {Object} config - 配置对象
   */
  static applyConfig(config) {
    // 应用字体到场景页；配置页字体由「应用设置 → 配置页字体」独立控制
    const isConfigUi = typeof PreferencesManager !== "undefined";
    if (config.fontFamily && !isConfigUi) {
      document.body.style.fontFamily = config.fontFamily;

      // 场景页图标的字体由 CSS 统一控制，这里只处理配置面板
      const configPanel = document.querySelector(".config-panel");
      if (configPanel) {
        configPanel.style.fontFamily = config.fontFamily;
      }

      // 应用到所有输入框和标签
      const inputs = document.querySelectorAll(
        ".config-input:not(.icon-arranger-wrapper .config-input)",
      );
      inputs.forEach((input) => {
        input.style.fontFamily = config.fontFamily;
      });

      const labels = document.querySelectorAll(".config-label");
      labels.forEach((label) => {
        label.style.fontFamily = config.fontFamily;
      });

      const hints = document.querySelectorAll(".config-hint");
      hints.forEach((hint) => {
        hint.style.fontFamily = config.fontFamily;
      });

      const groupTitles = document.querySelectorAll(
        ".config-group-title span:not(.group-title-icon)",
      );
      groupTitles.forEach((title) => {
        title.style.fontFamily = config.fontFamily;
      });

      const tabs = document.querySelectorAll(
        ".config-tab span:not(.config-tab-icon)",
      );
      tabs.forEach((tab) => {
        tab.style.fontFamily = config.fontFamily;
      });

      const buttons = document.querySelectorAll(
        ".save-config-btn, .about-btn span:not(.btn-icon), .color-format-toggle",
      );
      buttons.forEach((btn) => {
        btn.style.fontFamily = config.fontFamily;
      });

      const aboutText = document.querySelectorAll(
        ".about-container h3, .about-container p, .about-container li, .about-container span:not(.btn-icon):not(.group-title-icon), .about-container a",
      );
      aboutText.forEach((text) => {
        text.style.fontFamily = config.fontFamily;
      });
    }

    // 应用主题颜色
    if (config.themeColor) {
      ConfigApplier.applyThemeColor(config.themeColor);
    }

    // 应用侧栏背景色
    if (config.sidebarBgColor) {
      ConfigApplier.applySidebarBgColor(config.sidebarBgColor);
    }

    // 侧栏光晕开关（浏览器源场景页可选）
    const sceneSidebar = document.querySelector(".sidebar");
    if (sceneSidebar) {
      sceneSidebar.classList.toggle(
        "no-glow",
        config.showSidebarGlow === false,
      );
    }

    // 应用可见性设置
    ConfigApplier.setVisibility(".title-bar", config.showTitleBar !== false);
    ConfigApplier.setVisibility(".footer-bar", config.showFooterBar !== false);
    ConfigApplier.setVisibility(
      ".logo-placeholder",
      config.showLogoIcon !== false,
    );
    ConfigApplier.setVisibility(
      ".nav-icons-container",
      config.showNavIcons !== false,
    );
    ConfigApplier.setVisibility(
      ".bottom-icon-container",
      config.showBottomIcon !== false,
    );

    // 应用icon配置
    const logoIcon = document.getElementById("logo-icon");
    if (logoIcon) {
      logoIcon.textContent = ConfigApplier._decodeHtmlEntity(config.logoIcon) || "\uE700";
    }

    // 动态生成导航栏icons（传递侧栏背景色与高亮索引）
    ConfigApplier.renderNavIcons(
      config.navIconsBlack,
      config.sidebarBgColor,
      config.navActiveIndex,
    );

    // 应用底部icon
    const bottomIcon = document.getElementById("bottom-icon");
    if (bottomIcon) {
      bottomIcon.textContent = ConfigApplier._decodeHtmlEntity(config.bottomIcon) || "\uE713";
    }

    // 应用窗口标题
    const windowTitle = document.getElementById("window-title");
    if (windowTitle) {
      windowTitle.textContent = config.windowTitle ?? "";
      if (config.enableTitleBarFont) {
        if (config.windowTitleFont) {
          windowTitle.style.fontFamily = config.windowTitleFont;
        }
        // 标题栏高度随画布缩放；字号按 1080p 设计尺寸换算，并限制在可读且不撑破标题栏的范围内
        var configuredTitleSize = Number(config.windowTitleFontSize);
        if (!isFinite(configuredTitleSize) || configuredTitleSize <= 0) {
          configuredTitleSize = 20;
        }
        var fittedTitleSize = Math.min(
          32,
          Math.max(8, configuredTitleSize),
        );
        windowTitle.style.fontSize =
          "calc(" + fittedTitleSize + "px * var(--scene-scale, 1))";
      } else {
        windowTitle.style.fontFamily = "";
        windowTitle.style.fontSize = "";
      }
    }

    // 应用标题栏按钮
    ConfigApplier.renderTitleBarButtons(config);

    applierLog.debug("配置已应用");
  }

  /**
   * 应用主题颜色
   * @param {string} color - HEX颜色
   */
  static applyThemeColor(color) {
    if (
      typeof PreferencesManager !== "undefined" &&
      typeof PreferencesManager.resolveAccentColor === "function"
    ) {
      color = PreferencesManager.resolveAccentColor(color);
    }
    const style = document.getElementById("theme-style");
    if (!style) {
      const newStyle = document.createElement("style");
      newStyle.id = "theme-style";
      document.head.appendChild(newStyle);
    }

    const darkColor = ColorUtils.adjustColor(color, -20);
    const hoverColor = ColorUtils.adjustColor(color, 14);
    const sliderHoverColor = ColorUtils.adjustColor(color, 34);
    const softColor = ColorUtils.hexToRgba(color, 0.36);
    const shadowColor = ColorUtils.hexToRgba(color, 0.4);
    const brightness = ColorUtils.getColorBrightness(color);
    const textColor = brightness > 128 ? "#000000" : "#ffffff";

    const themeStyle = document.getElementById("theme-style");
    themeStyle.textContent = `
      :root {
        --theme-color: ${color};
        --theme-color-dark: ${darkColor};
        --theme-color-hover: ${hoverColor};
        --theme-color-soft: ${softColor};
        --theme-color-shadow: ${shadowColor};
        --theme-text-color: ${textColor};
        --logo-fg: ${textColor};
        --w10-color-accent: ${color};
        --w10-color-accent-hover: ${hoverColor};
        --w10-color-accent-pressed: ${darkColor};
        --w10-color-slider-thumb-hover: ${sliderHoverColor};
        --w10-color-selection-bg-checked: ${color};
        --w10-color-selection-bg-checked-hover: ${hoverColor};
      }
      
      .config-header,
      .save-config-btn {
        color: ${textColor};
      }
      
      .config-header-close {
        color: ${textColor};
      }
      
      .music-visualizer .bar {
        background: linear-gradient(180deg, ${color}, ${ColorUtils.adjustColor(color, 1.2)});
      }
    `;

    ConfigApplier.syncThemeColorMeta(color);

    if (
      window.preferencesManager &&
      typeof window.preferencesManager.updateThemeHint === "function"
    ) {
      window.preferencesManager.updateThemeHint();
    }
  }

  /**
   * 同步浏览器顶栏主题色（Safari 15–25 的 theme-color，Safari 26+ 由 CSS 顶栏取色）
   * @param {string} color - 已解析的 HEX 颜色
   */
  static syncThemeColorMeta(color) {
    if (typeof document === "undefined" || !document.head) return;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    const normalized = String(color || "").trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(normalized)) return;
    meta.setAttribute("content", normalized);
    try {
      window.localStorage.setItem("obs.themeColor", normalized);
    } catch (error) {
      // 忽略隐私模式或存储不可用
    }
  }

  /**
   * 应用侧栏背景色并自动调整icon颜色
   * @param {string} color - RGB或HEX颜色
   */
  static applySidebarBgColor(color) {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;

    const normalizedColor = String(color || "").startsWith("#")
      ? color
      : ColorUtils.rgbToHex(String(color || ""));
    const brightness = ColorUtils.getColorBrightness(normalizedColor);
    const iconColor = brightness > 180 ? "#111111" : "#f5f5f5";
    const iconRgb = ColorUtils.hexToRgb(iconColor);
    const sidebarRgb = ColorUtils.hexToRgb(normalizedColor);

    // 颜色统一通过 CSS 变量下发，图标透明度、悬停与激活态由样式表控制
    sidebar.style.setProperty("--sidebar-bg", normalizedColor);
    sidebar.style.setProperty(
      "--sidebar-bg-rgb",
      `${sidebarRgb.r}, ${sidebarRgb.g}, ${sidebarRgb.b}`,
    );
    sidebar.style.setProperty("--sidebar-fg", iconColor);
    sidebar.style.setProperty(
      "--sidebar-fg-rgb",
      `${iconRgb.r}, ${iconRgb.g}, ${iconRgb.b}`,
    );

  }

  /**
   * 设置元素可见性
   * @param {string} selector - CSS选择器
   * @param {boolean} visible - 是否显示
   */
  static setVisibility(selector, visible) {
    const element =
      selector.startsWith(".") || selector.startsWith("#")
        ? document.querySelector(selector)
        : document.getElementById(selector);
    if (element) {
      if (selector === ".title-bar") {
        element.classList.toggle("hidden", !visible);
        document.body.classList.toggle("titlebar-hidden", !visible);
        return;
      }

      element.style.display = visible ? "" : "none";
    }
  }

  /**
   * 动态生成导航栏icons
   * @param {string} iconsString - 逗号分隔的icon字符串
   * @param {string} sidebarBgColor - 侧栏背景色
   * @param {number} activeIndex - 高亮项索引，-1 表示无高亮
   */
  static renderNavIcons(iconsString, sidebarBgColor, activeIndex) {
    const container = document.getElementById("nav-icons-container");
    if (!container) return;

    container.innerHTML = "";

    if (!iconsString || iconsString.trim() === "") {
      return;
    }

    const icons = iconsString
      .split(",")
      .map((icon) => icon.trim())
      .filter((icon) => icon !== "");
    const rawActive = Number(activeIndex);
    const active = Number.isInteger(rawActive) && rawActive >= 0 ? rawActive : -1;

    icons.forEach((icon, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "nav-icon-btn";
      button.id = `nav-icon-dynamic-${index}`;
      button.textContent = ConfigApplier._decodeHtmlEntity(icon);
      if (index === active) {
        button.classList.add("is-active");
        button.setAttribute("aria-current", "true");
      }
      container.appendChild(button);
    });

    // 使用传入的侧栏背景色而不是尝试从CSS变量读取
    if (sidebarBgColor) {
      ConfigApplier.applySidebarBgColor(sidebarBgColor);
    }
  }

  /**
   * 获取固定的标题栏按钮定义（顺序不可更改）
   */
  static getTitleBarButtonDefinitions() {
    return [
      {
        key: "minimize",
        code: "E921",
        entity: "&#xE921;",
        title: "Minimize",
      },
      {
        key: "maximize",
        code: "E923",
        entity: "&#xE923;",
        glyph: "&#xE922;",
        restoreGlyph: "&#xE923;",
        title: "Maximize",
      },
      {
        key: "close",
        code: "E8BB",
        entity: "&#xE8BB;",
        title: "Close",
      },
    ];
  }

  /**
   * 解析标题栏按钮显隐状态，兼容旧版 titleBarButtons 字符串
   * @param {Object} config - 配置对象
   * @returns {{minimize: boolean, maximize: boolean, close: boolean}}
   */
  static resolveTitleBarButtonVisibility(config) {
    const defs = ConfigApplier.getTitleBarButtonDefinitions();
    const result = {};
    const visibility = config && config.titleBarButtonVisibility;

    if (visibility && typeof visibility === "object") {
      defs.forEach((def) => {
        result[def.key] = visibility[def.key] !== false;
      });
      return result;
    }

    const legacyString =
      config && typeof config.titleBarButtons === "string"
        ? config.titleBarButtons
        : "";

    // 旧版中空值会回退为显示全部三个按钮
    if (legacyString.trim() === "") {
      defs.forEach((def) => {
        result[def.key] = true;
      });
      return result;
    }

    const presentCodes = legacyString
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean)
      .map((token) => {
        const entityMatch = token.match(/^&#x([0-9A-Fa-f]+);$/);
        if (entityMatch) {
          return entityMatch[1].toUpperCase().padStart(4, "0");
        }
        const codePoint = token.codePointAt(0);
        return codePoint
          ? codePoint.toString(16).toUpperCase().padStart(4, "0")
          : "";
      });

    const matchedKnownButton = defs.some((def) =>
      presentCodes.includes(def.code),
    );

    defs.forEach((def) => {
      result[def.key] = matchedKnownButton
        ? presentCodes.includes(def.code)
        : true;
    });
    return result;
  }

  /**
   * 根据显隐状态生成兼容旧版的 titleBarButtons 字符串
   */
  static buildTitleBarButtonsString(visibility) {
    return ConfigApplier.getTitleBarButtonDefinitions()
      .filter((def) => !visibility || visibility[def.key] !== false)
      .map((def) => def.entity)
      .join(",");
  }

  /**
   * 动态生成标题栏按钮（固定为最小化、最大化/还原、关闭）
   * @param {Object} config - 配置对象
   */
  static renderTitleBarButtons(config) {
    const controlButtons = document.querySelector(
      ".title-bar .control-buttons",
    );
    if (!controlButtons) return;

    const visibility = ConfigApplier.resolveTitleBarButtonVisibility(config);
    controlButtons.innerHTML = "";

    ConfigApplier.getTitleBarButtonDefinitions().forEach((def) => {
      if (!visibility[def.key]) return;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "control-button";
      button.id = `titlebar-btn-${def.key}`;
      button.dataset.action = def.key;
      button.innerHTML = def.glyph || def.entity;
      button.title = def.title;
      button.setAttribute("aria-label", def.title);

      if (def.key === "maximize") {
        ConfigApplier.setTitleBarMaximizeState(
          button,
          !!(config && config.titleBarMaximized === true),
        );
      }

      controlButtons.appendChild(button);
    });
  }

  /**
   * 同步配置页中最大化/还原卡片的状态显示
   * @param {boolean} maximized
   */
  static syncTitleBarMaximizeCard(maximized) {
    const card = document.getElementById("titlebar-maximize-card");
    if (!card) return;
    const isMaximized = !!maximized;
    card.dataset.state = isMaximized ? "maximized" : "normal";
    card.setAttribute("aria-pressed", String(isMaximized));
    const stateLabel = isMaximized ? "当前状态：还原" : "当前状态：最大化";
    card.setAttribute("aria-label", stateLabel);
    card.removeAttribute("title");
    const glyph = document.getElementById("titlebar-maximize-glyph");
    if (glyph) {
      glyph.textContent = String.fromCodePoint(isMaximized ? 0xe923 : 0xe922);
    }
    const label = document.getElementById("titlebar-maximize-label");
    if (label) {
      label.textContent = isMaximized ? "还原" : "最大化";
    }
  }

  /**
   * 切换标题栏中间按钮的最大化 / 还原图标和状态
   * @param {HTMLButtonElement} button
   * @param {boolean} maximized
   */
  static setTitleBarMaximizeState(button, maximized) {
    if (!button) return;
    const def = ConfigApplier.getTitleBarButtonDefinitions().find(
      (item) => item.key === "maximize",
    );
    if (!def) return;

    const isMaximized = !!maximized;
    button.dataset.state = isMaximized ? "maximized" : "normal";
    button.innerHTML = isMaximized
      ? def.restoreGlyph || def.glyph || def.entity
      : def.glyph || def.entity;
    const label = isMaximized ? "Restore" : "Maximize";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(isMaximized));
  }
}
