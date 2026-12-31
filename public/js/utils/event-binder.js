/**
 * 事件绑定管理 - 处理所有UI事件的绑定
 */
const uiLog = ObsLog.scope("ui");

class EventBinder {
  constructor(configManager) {
    this.configManager = configManager;
    this.iconPicker = new IconPicker(configManager);
  }

  bindConfigEvents() {
    this.bindSectionCollapse();
    this.bindFontSettings();
    this.bindThemeColorSettings();
    this.bindSidebarBgColorSettings();
    this.bindIconSettings();
    this.bindWindowTitleSettings();
    this.bindTitleBarButtonSettings();
    this.bindToggle("toggle-titlebar", "showTitleBar");
    this.bindToggle("toggle-footer-bar", "showFooterBar");
    this.bindToggle("toggle-sidebar-glow", "showSidebarGlow");
    this.bindToggle("toggle-titlebar-font", "enableTitleBarFont");
    this.bindToggle("toggle-logo-icon", "showLogoIcon");
    this.bindToggle("toggle-nav-icons", "showNavIcons");
    this.bindToggle("toggle-bottom-icon", "showBottomIcon");
    this.bindPanelControls();
    this.bindNavCollapse();
    this.bindAboutButtons();
    this.bindCopyUrlButton();
  }

  bindSectionCollapse() {
    const groups = Array.from(
      document.querySelectorAll(
        ".config-page:not(#page-about) .config-section-group[data-collapse-key]",
      ),
    );
    if (!groups.length) return;

    const storageKey = "obs.config.collapsedGroups";
    const readCollapsedState = () => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? parsed
          : {};
      } catch (error) {
        return {};
      }
    };
    const persistCollapsedState = (state) => {
      try {
        if (Object.keys(state).length === 0) {
          window.localStorage.removeItem(storageKey);
        } else {
          window.localStorage.setItem(storageKey, JSON.stringify(state));
        }
      } catch (error) {
        // 本地存储不可用时仅保留当前页面状态
      }
    };

    const collapsedState = readCollapsedState();

    groups.forEach((group) => {
      const key = group.dataset.collapseKey;
      const title = group.querySelector(".config-group-title");
      if (!key || !title || group.querySelector(".config-group-body")) return;

      const body = document.createElement("div");
      body.className = "collapsible-content config-group-body";
      body.id = title.getAttribute("aria-controls") || `config-group-body-${key}`;
      const inner = document.createElement("div");
      inner.className = "collapsible-content-inner config-group-body-inner";
      body.appendChild(inner);

      let sibling = title.nextSibling;
      while (sibling) {
        const next = sibling.nextSibling;
        inner.appendChild(sibling);
        sibling = next;
      }
      group.appendChild(body);

      let collapsed = collapsedState[key] === true;
      const applyState = (nextCollapsed, persist) => {
        collapsed = nextCollapsed;
        group.classList.toggle("is-collapsed", collapsed);
        body.classList.toggle("collapsed", collapsed);
        body.toggleAttribute("inert", collapsed);
        body.setAttribute("aria-hidden", String(collapsed));
        title.setAttribute("aria-expanded", String(!collapsed));
        if (!persist) return;

        if (collapsed) {
          collapsedState[key] = true;
        } else {
          delete collapsedState[key];
        }
        persistCollapsedState(collapsedState);
      };

      applyState(collapsed, false);
      title.addEventListener("click", () => {
        applyState(!collapsed, true);
      });
    });
  }

  bindFontSettings() {
    const fontFamilyInput = document.getElementById("font-family");
    if (fontFamilyInput) {
      fontFamilyInput.value =
        this.configManager.config.fontFamily ||
        "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif";
      fontFamilyInput.addEventListener("change", (e) => {
        this.configManager.config.fontFamily = e.target.value;
        ConfigApplier.applyConfig(this.configManager.config);
        this.configManager.scheduleSaveConfig();
      });
    }
  }

  bindThemeColorSettings() {
    this.bindInlineColorSetting({
      colorInputId: "theme-color",
      valueInputId: "theme-color-value",
      toggleId: "theme-color-toggle",
      configKey: "themeColor",
      fallbackHex: "#006eca",
      applyColor: (hex) => ConfigApplier.applyThemeColor(hex),
    });
  }

  bindSidebarBgColorSettings() {
    this.bindInlineColorSetting({
      colorInputId: "sidebar-bg-color",
      valueInputId: "sidebar-bg-color-value",
      toggleId: "sidebar-bg-color-toggle",
      configKey: "sidebarBgColor",
      fallbackHex: "#1a1a1a",
      applyColor: (hex) => ConfigApplier.applySidebarBgColor(hex),
    });
  }

  bindInlineColorSetting({
    colorInputId,
    valueInputId,
    toggleId,
    configKey,
    fallbackHex,
    applyColor,
  }) {
    const colorInput = document.getElementById(colorInputId);
    if (!colorInput) return;

    const valueInput = document.getElementById(valueInputId);
    const toggleBtn = document.getElementById(toggleId);
    const initialHex =
      ColorUtils.normalizeHex(this.configManager.config[configKey]) ||
      fallbackHex;
    colorInput.value = initialHex;

    const getFormat = () => toggleBtn?.dataset.format || "hex";

    const setFormat = (format) => {
      if (!toggleBtn) return;
      toggleBtn.dataset.format = format;
      toggleBtn.textContent = format.toUpperCase();
    };

    const renderValue = () => {
      if (!valueInput) return;
      this.updateColorDisplay(colorInput.value, valueInput, getFormat());
    };

    const applyHex = (hex, { commit = false } = {}) => {
      const normalized = ColorUtils.normalizeHex(hex);
      if (!normalized) return;
      if (colorInput.value !== normalized) {
        colorInput.value = normalized;
      }
      this.configManager.config[configKey] = normalized;
      applyColor(normalized);
      if (commit) this.configManager.scheduleSaveConfig();
    };

    const parseValue = (raw) => {
      const currentFormat = getFormat();
      const detected =
        ColorUtils.detectColorFormat(raw, currentFormat) || currentFormat;
      const hex = ColorUtils.parseColorCode(raw, detected);
      if (hex) return { hex, format: detected };
      const fallbackHex = ColorUtils.parseColorCode(raw, currentFormat);
      if (fallbackHex) return { hex: fallbackHex, format: currentFormat };
      return null;
    };

    const syncParsedValue = (
      raw,
      { commit = false, normalize = false } = {},
    ) => {
      const parsed = parseValue(raw);
      if (!parsed) {
        if (normalize) renderValue();
        return;
      }
      if (parsed.format !== getFormat()) {
        setFormat(parsed.format);
        this.updateColorInputMeta(valueInput, parsed.format);
      }
      applyHex(parsed.hex, { commit });
      if (normalize) renderValue();
    };

    if (valueInput) {
      this.updateColorInputMeta(valueInput, getFormat());
      renderValue();

      toggleBtn?.addEventListener("click", () => {
        const formats = ["hex", "rgb", "hsl"];
        const currentFormat = getFormat();
        const nextFormat =
          formats[(formats.indexOf(currentFormat) + 1) % formats.length];
        setFormat(nextFormat);
        valueInput.value = ColorUtils.formatColorCode(
          colorInput.value,
          nextFormat,
        );
        this.updateColorInputMeta(valueInput, nextFormat);
      });

      valueInput.addEventListener("input", () => {
        let raw = valueInput.value;
        if (raw.includes("，")) {
          raw = raw.replace(/，/g, ",");
          valueInput.value = raw;
        }
        syncParsedValue(raw);
      });

      valueInput.addEventListener("paste", (event) => {
        const clipboard = event.clipboardData || window.clipboardData;
        if (!clipboard) return;
        const text = clipboard.getData("text");
        if (!text || !text.trim()) return;
        event.preventDefault();
        valueInput.value = text.replace(/，/g, ",").trim();
        valueInput.dispatchEvent(new Event("input", { bubbles: true }));
        valueInput.dispatchEvent(new Event("change", { bubbles: true }));
      });

      valueInput.addEventListener("change", () => {
        const raw = valueInput.value.replace(/，/g, ",");
        valueInput.value = raw;
        syncParsedValue(raw, { commit: true, normalize: true });
      });

      valueInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        valueInput.blur();
      });
    }

    colorInput.addEventListener("change", (e) => {
      const hex = ColorUtils.normalizeHex(e.target.value) || fallbackHex;
      this.configManager.config[configKey] = hex;
      applyColor(hex);
      renderValue();
      this.configManager.scheduleSaveConfig();
    });

    colorInput.addEventListener("input", (e) => {
      const hex = ColorUtils.normalizeHex(e.target.value) || fallbackHex;
      this.configManager.config[configKey] = hex;
      applyColor(hex);
      renderValue();
    });
  }

  bindIconSettings() {
    this.iconPicker.createSinglePicker("logo-icon-picker", "logoIcon", {
      defaultCode: "E700",
    });
    this.iconPicker.createArranger("nav-icons-arranger", "navIconsBlack", {
      activeConfigKey: "navActiveIndex",
    });
    this.iconPicker.createSinglePicker("bottom-icon-picker", "bottomIcon", {
      defaultCode: "E713",
    });
  }

  bindWindowTitleSettings() {
    const windowTitleInput = document.getElementById("window-title-input");
    if (windowTitleInput) {
      windowTitleInput.value =
        this.configManager.config.windowTitle || "OBS Windows 10 Background";
      windowTitleInput.addEventListener("change", (e) => {
        this.configManager.config.windowTitle = e.target.value;
        this.configManager.scheduleSaveConfig();
      });
    }

    const windowTitleFontInput = document.getElementById(
      "window-title-font-input",
    );
    if (windowTitleFontInput) {
      windowTitleFontInput.value =
        this.configManager.config.windowTitleFont ||
        "Segoe UI, 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif";
      windowTitleFontInput.addEventListener("change", (e) => {
        this.configManager.config.windowTitleFont = e.target.value;
        this.configManager.scheduleSaveConfig();
      });
    }

    const windowTitleFontSizeInput = document.getElementById(
      "window-title-font-size-input",
    );
    if (windowTitleFontSizeInput) {
      windowTitleFontSizeInput.value =
        this.configManager.config.windowTitleFontSize || 20;
      windowTitleFontSizeInput.addEventListener("change", (e) => {
        const parsed = parseInt(e.target.value, 10);
        const size = Number.isFinite(parsed)
          ? Math.min(32, Math.max(8, parsed))
          : 20;
        e.target.value = size;
        this.configManager.config.windowTitleFontSize = size;
        this.configManager.scheduleSaveConfig();
      });
    }
  }

  bindTitleBarButtonSettings() {
    const toggles = document.querySelectorAll(".titlebar-button-toggle");
    toggles.forEach((toggle) => {
      const key = toggle.dataset.button;
      const visibility = ConfigApplier.resolveTitleBarButtonVisibility(
        this.configManager.config,
      );
      toggle.classList.toggle("active", !!visibility[key]);
      toggle.setAttribute("aria-pressed", String(!!visibility[key]));

      toggle.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();

        const nextVisibility = {
          ...ConfigApplier.resolveTitleBarButtonVisibility(
            this.configManager.config,
          ),
        };
        nextVisibility[key] = !nextVisibility[key];

        this.configManager.config.titleBarButtonVisibility = nextVisibility;
        this.configManager.config.titleBarButtons =
          ConfigApplier.buildTitleBarButtonsString(nextVisibility);

        toggle.classList.toggle("active", nextVisibility[key]);
        toggle.setAttribute("aria-pressed", String(nextVisibility[key]));

        ConfigApplier.applyConfig(this.configManager.config);
        this.configManager.scheduleSaveConfig();
      });
    });

    const maximizeCard = document.getElementById("titlebar-maximize-card");
    if (maximizeCard) {
      const syncMaximizeCard = () => {
        ConfigApplier.syncTitleBarMaximizeCard(
          this.configManager.config.titleBarMaximized === true,
        );
      };
      const toggleMaximized = () => {
        this.configManager.config.titleBarMaximized =
          this.configManager.config.titleBarMaximized !== true;
        syncMaximizeCard();
        ConfigApplier.applyConfig(this.configManager.config);
        this.configManager.scheduleSaveConfig();
      };

      syncMaximizeCard();
      maximizeCard.addEventListener("click", (e) => {
        if (e.target.closest(".titlebar-button-toggle")) return;
        toggleMaximized();
      });
      maximizeCard.addEventListener("keydown", (e) => {
        if (e.target !== maximizeCard) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleMaximized();
        }
      });
    }
  }

  bindPanelControls() {
    const saveBtnIds = ["btn-save-topbar"];
    saveBtnIds.forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener("click", async (e) => {
          e.preventDefault();
          await this.configManager.saveConfig();
        });
      }
    });
  }

  bindNavCollapse() {
    const nav = document.getElementById("config-nav");
    const toggle = document.getElementById("config-nav-toggle");
    if (!nav || !toggle) return;

    const toggleIcon = toggle.querySelector(".nav-toggle-icon");
    const toggleText = toggle.querySelector(".nav-text");
    const hoverDelay = 700;
    const expandIcon = "\uE76C";
    const collapseIcon = "\uE76B";
    const pinIcon = "\uE718";
    const storageKey = "obs.config.navPinned";

    const readPinned = () => {
      try {
        return window.localStorage.getItem(storageKey) === "1";
      } catch (error) {
        return false;
      }
    };

    const persistPinned = (value) => {
      try {
        window.localStorage.setItem(storageKey, value ? "1" : "0");
      } catch (error) {
        // 浏览器禁用本地存储时仅保留当前页面状态
      }
    };

    let pinned = readPinned();
    let hovered = false;
    let hoverTimer = null;
    const isHoverExpandEnabled = () =>
      this.configManager.preferencesManager.get("sidebarHoverExpand") !== false;

    const clearHoverTimer = () => {
      if (hoverTimer !== null) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
    };

    const render = () => {
      const expanded = pinned || hovered;
      const label = pinned
        ? "收起导航栏"
        : hovered
          ? "固定侧边栏"
          : "展开导航栏";

      nav.classList.toggle("expanded", expanded);
      nav.classList.toggle("pinned", pinned);
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute("aria-label", label);
      window.W10Tooltip?.hide();
      for (const item of nav.querySelectorAll(".config-nav-item[aria-label]")) {
        if (expanded) item.removeAttribute("data-w10-tooltip");
        else item.dataset.w10Tooltip = item.getAttribute("aria-label");
      }
      if (toggleIcon) {
        toggleIcon.textContent = pinned
          ? collapseIcon
          : hovered
            ? pinIcon
            : expandIcon;
      }
      if (toggleText) toggleText.textContent = label;
    };

    nav.addEventListener("mouseenter", () => {
      if (pinned || hovered || !isHoverExpandEnabled()) return;
      clearHoverTimer();
      hoverTimer = window.setTimeout(() => {
        hoverTimer = null;
        hovered = true;
        render();
      }, hoverDelay);
    });

    nav.addEventListener("mouseleave", () => {
      clearHoverTimer();
      if (pinned) return;
      hovered = false;
      render();
    });

    window.addEventListener("config:preferenceschange", () => {
      if (isHoverExpandEnabled()) return;
      clearHoverTimer();
      if (!hovered) return;
      hovered = false;
      render();
    });

    toggle.addEventListener("click", () => {
      clearHoverTimer();
      if (pinned) {
        pinned = false;
        hovered = false;
      } else {
        // 悬停展开状态下点击按钮同样视为固定展开
        pinned = true;
      }
      persistPinned(pinned);
      render();
    });

    render();
    document.documentElement.classList.remove("nav-init-pinned");
  }

  bindAboutButtons() {
    const helpBtn = document.getElementById("btn-help");
    if (helpBtn) {
      helpBtn.addEventListener("click", () => {
        DialogManager.showHelpModal();
      });
    }

    const changelogBtn = document.getElementById("btn-changelog");
    if (changelogBtn) {
      changelogBtn.addEventListener("click", () => {
        DialogManager.showChangelogModal();
      });
    }

    const noticesBtn = document.getElementById("btn-third-party-notices");
    if (noticesBtn) {
      noticesBtn.addEventListener("click", () => {
        DialogManager.showThirdPartyNoticesModal();
      });
    }

    const checkUpdateBtn = document.getElementById("btn-check-update");
    if (checkUpdateBtn) {
      checkUpdateBtn.addEventListener("click", () => {
        this.configManager.checkForUpdates({ manual: true });
      });
    }

    const downloadFontBtn = document.getElementById("btn-download-font");
    if (downloadFontBtn) {
      downloadFontBtn.addEventListener("click", () => {
        window.open("https://aka.ms/SegoeFonts", "_blank");
      });
    }


    const resetBtn = document.getElementById("btn-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        DialogManager.showResetConfirmDialog(async () => {
          await this.configManager.resetToDefaultConfig();
        });
      });
    }
  }

  bindCopyUrlButton() {
    const copyUrlBtnIds = [
      "btn-copy-url",
      "btn-copy-url-appearance",
      "btn-copy-url-about",
    ];
    copyUrlBtnIds.forEach((btnId) => {
      const copyUrlBtn = document.getElementById(btnId);
      if (!copyUrlBtn) return;

      copyUrlBtn.addEventListener("click", () => {
        const currentUrl = window.location.href;
        const url = new URL(currentUrl);
        const port = url.port || (url.protocol === "https:" ? "443" : "80");
        const obsUrl = `http://localhost:${port}`;

        const fallbackCopy = () => {
          const textarea = document.createElement("textarea");
          textarea.value = obsUrl;
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.appendChild(textarea);
          textarea.select();
          try {
            const copied = document.execCommand("copy");
            if (copied) {
              this.configManager.notificationManager.showCopyUrlNotification(
                obsUrl,
                this.configManager.getUiAccentColor(),
              );
            }
          } catch (e) {
            uiLog.error("复制地址失败:", e);
          }
          document.body.removeChild(textarea);
        };

        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard
            .writeText(obsUrl)
            .then(() => {
              this.configManager.notificationManager.showCopyUrlNotification(
                obsUrl,
                this.configManager.getUiAccentColor(),
              );
            })
            .catch(fallbackCopy);
        } else {
          fallbackCopy();
        }
      });
    });
  }

  bindToggle(toggleId, configKey, defaultOn = true) {
    const toggle = document.getElementById(toggleId);
    if (toggle) {
      const collapsibleMap = {
        showTitleBar: "titlebar-details",
        enableTitleBarFont: "titlebar-font-details",
        showLogoIcon: "logo-icon-details",
        showNavIcons: "nav-icons-details",
        showBottomIcon: "bottom-icon-details",
      };
      const collapsibleId = collapsibleMap[configKey] || null;
      const syncCollapsedState = () => {
        if (!collapsibleId) return;
        const collapsible = document.getElementById(collapsibleId);
        if (!collapsible) return;
        const collapsed = defaultOn
          ? this.configManager.config[configKey] === false
          : !this.configManager.config[configKey];
        collapsible.classList.toggle("collapsed", collapsed);
        const section = toggle.closest(".config-section");
        if (section) section.classList.toggle("is-collapsed", collapsed);
      };

      const active = defaultOn
        ? this.configManager.config[configKey] !== false
        : this.configManager.config[configKey] === true;
      toggle.classList.toggle("active", active);
      syncCollapsedState();
      toggle.setAttribute("aria-pressed", String(active));

      toggle.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.classList.toggle("active");
        toggle.setAttribute("aria-pressed", String(toggle.classList.contains("active")));
        this.configManager.config[configKey] =
          toggle.classList.contains("active");

        syncCollapsedState();

        this.configManager.scheduleSaveConfig();
      });
    }
  }

  toggleColorFormat(toggleBtn, colorInput, valueDisplay) {
    const formats = ["hex", "rgb", "hsl"];
    let currentFormat = toggleBtn.dataset.format || "hex";
    let currentIndex = formats.indexOf(currentFormat);
    let nextIndex = (currentIndex + 1) % formats.length;
    let nextFormat = formats[nextIndex];

    toggleBtn.dataset.format = nextFormat;
    toggleBtn.textContent = nextFormat.toUpperCase();

    this.updateColorDisplay(colorInput.value, valueDisplay, nextFormat);
  }

  getColorInputMeta(format) {
    if (format === "rgb") {
      return {
        placeholder: "0, 120, 215",
        ariaLabel: "RGB 颜色值，依次为红、绿、蓝，使用逗号或空格分隔",
      };
    }
    if (format === "hsl") {
      return {
        placeholder: "210, 100, 50",
        ariaLabel: "HSL 颜色值，依次为色相、饱和度、亮度，使用逗号或空格分隔",
      };
    }
    return {
      placeholder: "#000000",
      ariaLabel: "十六进制颜色值",
    };
  }

  updateColorInputMeta(valueInput, format) {
    if (!valueInput) return;
    const meta = this.getColorInputMeta(format);
    valueInput.placeholder = meta.placeholder;
    valueInput.setAttribute("aria-label", meta.ariaLabel);
  }

  updateColorDisplay(hexColor, valueDisplay, format) {
    if (!valueDisplay) return;
    const formatted = ColorUtils.formatColorCode(hexColor, format);
    if (formatted) {
      valueDisplay.value = formatted;
    }
    this.updateColorInputMeta(valueDisplay, format);
  }

  /**
   * 绑定配置管理事件
   */
  bindProfileEvents() {
    // 配置选择器
    const profileSelector = document.getElementById("profile-selector");
    if (profileSelector) {
      profileSelector.addEventListener("change", (e) => {
        const profileId = e.target.value;
        this.configManager.switchProfile(profileId);
      });
    }

    // 新建配置按钮
    const newProfileBtn = document.getElementById("btn-new-profile");
    if (newProfileBtn) {
      newProfileBtn.addEventListener("click", () => {
        this.configManager.createProfile(newProfileBtn);
      });
    }

    // 重命名配置按钮
    const renameProfileBtn = document.getElementById("btn-rename-profile");
    if (renameProfileBtn) {
      renameProfileBtn.addEventListener("click", () => {
        this.configManager.renameProfile(renameProfileBtn);
      });
    }

    // 复制配置按钮
    const duplicateProfileBtn = document.getElementById(
      "btn-duplicate-profile",
    );
    if (duplicateProfileBtn) {
      duplicateProfileBtn.addEventListener("click", () => {
        this.configManager.duplicateProfile();
      });
    }

    // 删除配置按钮
    const deleteProfileBtn = document.getElementById("btn-delete-profile");
    if (deleteProfileBtn) {
      deleteProfileBtn.addEventListener("click", () => {
        this.configManager.deleteProfile(deleteProfileBtn);
      });
    }
  }
}
