/**
 * 事件绑定管理 - 处理所有UI事件的绑定
 */
class EventBinder {
  constructor(configManager) {
    this.configManager = configManager;
    this.iconPicker = new IconPicker(configManager);
  }

  bindConfigEvents() {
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
    this.bindNavSwitching();
    this.bindAboutButtons();
    this.bindCopyUrlButton();
  }

  bindFontSettings() {
    const fontFamilyInput = document.getElementById("font-family");
    if (fontFamilyInput) {
      fontFamilyInput.value =
        this.configManager.config.fontFamily ||
        "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif";
      fontFamilyInput.addEventListener("change", (e) => {
        this.configManager.config.fontFamily = e.target.value;
        ConfigApplier.applyConfig(this.configManager.config);
        this.configManager.scheduleSaveConfig();
      });
    }
  }

  bindThemeColorSettings() {
    const themeColorInput = document.getElementById("theme-color");
    if (themeColorInput) {
      themeColorInput.value = this.configManager.config.themeColor || "#006eca";
      const themeColorValue = document.getElementById("theme-color-value");
      const themeColorToggle = document.getElementById("theme-color-toggle");

      if (themeColorValue) {
        themeColorValue.value = themeColorInput.value;
      }

      if (themeColorToggle) {
        themeColorToggle.addEventListener("click", () => {
          this.toggleColorFormat(
            themeColorToggle,
            themeColorInput,
            themeColorValue,
          );
        });
      }

      if (themeColorValue) {
        themeColorValue.addEventListener("input", (e) => {
          const format = themeColorToggle?.dataset.format || "hex";
          const hexColor = ColorUtils.parseColorInput(e.target.value, format);
          if (hexColor) {
            themeColorInput.value = hexColor;
            this.configManager.config.themeColor = hexColor;
            ConfigApplier.applyThemeColor(hexColor);
          }
        });

        themeColorValue.addEventListener("change", (e) => {
          const format = themeColorToggle?.dataset.format || "hex";
          const hexColor = ColorUtils.parseColorInput(e.target.value, format);
          if (hexColor) {
            themeColorInput.value = hexColor;
            this.configManager.config.themeColor = hexColor;
            ConfigApplier.applyThemeColor(hexColor);
            this.updateColorDisplay(hexColor, themeColorValue, format);
            this.configManager.scheduleSaveConfig();
          } else {
            this.updateColorDisplay(
              themeColorInput.value,
              themeColorValue,
              format,
            );
          }
        });
      }

      themeColorInput.addEventListener("change", (e) => {
        this.configManager.config.themeColor = e.target.value;
        ConfigApplier.applyThemeColor(e.target.value);
        if (themeColorValue && themeColorToggle) {
          const format = themeColorToggle.dataset.format || "hex";
          this.updateColorDisplay(e.target.value, themeColorValue, format);
        }
        this.configManager.scheduleSaveConfig();
      });

      themeColorInput.addEventListener("input", (e) => {
        const hexColor = ColorUtils.rgbToHex(e.target.value);
        this.configManager.config.themeColor = hexColor;
        ConfigApplier.applyThemeColor(hexColor);
        if (themeColorValue && themeColorToggle) {
          const format = themeColorToggle.dataset.format || "hex";
          this.updateColorDisplay(hexColor, themeColorValue, format);
        }
      });
    }
  }

  bindSidebarBgColorSettings() {
    const sidebarBgColorInput = document.getElementById("sidebar-bg-color");
    if (sidebarBgColorInput) {
      const hexColor = ColorUtils.rgbToHex(
        this.configManager.config.sidebarBgColor || "#1a1a1a",
      );
      sidebarBgColorInput.value = hexColor;
      const sidebarBgColorValue = document.getElementById(
        "sidebar-bg-color-value",
      );
      const sidebarBgColorToggle = document.getElementById(
        "sidebar-bg-color-toggle",
      );

      if (sidebarBgColorValue) {
        sidebarBgColorValue.value = hexColor;
      }

      if (sidebarBgColorToggle) {
        sidebarBgColorToggle.addEventListener("click", () => {
          this.toggleColorFormat(
            sidebarBgColorToggle,
            sidebarBgColorInput,
            sidebarBgColorValue,
          );
        });
      }

      if (sidebarBgColorValue) {
        sidebarBgColorValue.addEventListener("input", (e) => {
          const format = sidebarBgColorToggle?.dataset.format || "hex";
          const hexColor = ColorUtils.parseColorInput(e.target.value, format);
          if (hexColor) {
            sidebarBgColorInput.value = hexColor;
            this.configManager.config.sidebarBgColor = hexColor;
            ConfigApplier.applySidebarBgColor(hexColor);
          }
        });

        sidebarBgColorValue.addEventListener("change", (e) => {
          const format = sidebarBgColorToggle?.dataset.format || "hex";
          const hexColor = ColorUtils.parseColorInput(e.target.value, format);
          if (hexColor) {
            sidebarBgColorInput.value = hexColor;
            this.configManager.config.sidebarBgColor = hexColor;
            ConfigApplier.applySidebarBgColor(hexColor);
            this.updateColorDisplay(hexColor, sidebarBgColorValue, format);
            this.configManager.scheduleSaveConfig();
          } else {
            this.updateColorDisplay(
              sidebarBgColorInput.value,
              sidebarBgColorValue,
              format,
            );
          }
        });
      }

      sidebarBgColorInput.addEventListener("change", (e) => {
        this.configManager.config.sidebarBgColor = e.target.value;
        ConfigApplier.applySidebarBgColor(e.target.value);
        if (sidebarBgColorValue && sidebarBgColorToggle) {
          const format = sidebarBgColorToggle.dataset.format || "hex";
          this.updateColorDisplay(e.target.value, sidebarBgColorValue, format);
        }
        this.configManager.scheduleSaveConfig();
      });

      sidebarBgColorInput.addEventListener("input", (e) => {
        const hexColor = ColorUtils.rgbToHex(e.target.value);
        this.configManager.config.sidebarBgColor = hexColor;
        ConfigApplier.applySidebarBgColor(hexColor);
        if (sidebarBgColorValue && sidebarBgColorToggle) {
          const format = sidebarBgColorToggle.dataset.format || "hex";
          this.updateColorDisplay(hexColor, sidebarBgColorValue, format);
        }
      });
    }
  }

  bindIconSettings() {
    this.iconPicker.createSinglePicker("logo-icon-picker", "logoIcon", {
      defaultCode: "E700",
    });
    this.iconPicker.createArranger("nav-icons-arranger", "navIconsBlack");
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
        this.configManager.config.windowTitleFontSize || 14;
      windowTitleFontSizeInput.addEventListener("change", (e) => {
        const parsed = parseInt(e.target.value, 10);
        const size = Number.isFinite(parsed)
          ? Math.min(18, Math.max(11, parsed))
          : 14;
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
  }

  bindPanelControls() {
    const saveBtnIds = [
      "save-config-btn",
      "save-config-btn-appearance",
      "save-config-btn-sidebar",
      "btn-save-topbar",
    ];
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

    let pinned = false;
    let hovered = false;
    let hoverTimer = null;

    const clearHoverTimer = () => {
      if (hoverTimer !== null) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
    };

    const render = () => {
      const expanded = pinned || hovered;
      const label = expanded ? "收起导航栏" : "展开导航栏";

      nav.classList.toggle("expanded", expanded);
      nav.classList.toggle("pinned", pinned);
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.title = label;
      toggle.setAttribute("aria-label", label);
      if (toggleIcon) toggleIcon.textContent = expanded ? collapseIcon : expandIcon;
      if (toggleText) toggleText.textContent = label;
    };

    nav.addEventListener("mouseenter", () => {
      if (pinned || hovered) return;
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

    toggle.addEventListener("click", () => {
      clearHoverTimer();
      if (pinned) {
        pinned = false;
        hovered = false;
      } else {
        // 悬停展开状态下点击按钮同样视为固定展开
        pinned = true;
      }
      render();
    });

    render();
  }

  bindNavSwitching() {
    const navItems = document.querySelectorAll(".config-nav-item[data-page]");
    const pages = document.querySelectorAll(".config-page");

    navItems.forEach((item) => {
      item.addEventListener("click", () => {
        const pageId = item.dataset.page;

        navItems.forEach((n) => n.classList.remove("active"));
        pages.forEach((p) => p.classList.remove("active"));

        item.classList.add("active");
        const targetPage = document.getElementById(pageId);
        if (targetPage) {
          targetPage.classList.add("active");
        }
      });
    });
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

        const fallbackCopy = (err) => {
          if (err) console.error("复制失败:", err);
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
                this.configManager.config?.themeColor || "#006eca",
              );
            }
          } catch (e) {
            console.error("降级复制也失败:", e);
          }
          document.body.removeChild(textarea);
        };

        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard
            .writeText(obsUrl)
            .then(() => {
              this.configManager.notificationManager.showCopyUrlNotification(
                obsUrl,
                this.configManager.config?.themeColor || "#006eca",
              );
            })
            .catch(fallbackCopy);
        } else {
          fallbackCopy();
        }
      });
    });
  }

  bindToggle(toggleId, configKey) {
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
        const collapsed = this.configManager.config[configKey] === false;
        collapsible.classList.toggle("collapsed", collapsed);
        const section = toggle.closest(".config-section");
        if (section) section.classList.toggle("is-collapsed", collapsed);
      };

      const active = this.configManager.config[configKey] !== false;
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

  updateColorDisplay(hexColor, valueDisplay, format) {
    if (!valueDisplay) return;

    switch (format) {
      case "hex":
        valueDisplay.value = hexColor.toUpperCase();
        break;
      case "rgb":
        const rgb = ColorUtils.hexToRgb(hexColor);
        valueDisplay.value = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
        break;
      case "hsl":
        const hsl = ColorUtils.hexToHsl(hexColor);
        valueDisplay.value = `hsl(${hsl.h}°, ${hsl.s}%, ${hsl.l}%)`;
        break;
    }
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
