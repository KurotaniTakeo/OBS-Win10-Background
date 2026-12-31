/**
 * 配置页全局设置
 * 只影响配置页与服务本身；场景配置仍由 ConfigManager 管理。
 */

const prefsLog = ObsLog.scope("preferences");

class PreferencesManager {
  static DEFAULTS = Object.freeze({
    version: 1,
    followThemeColor: true,
    autoSave: true,
    autoSaveDelayMs: 250,
    sceneApplyDelayMs: 250,
    sidebarHoverExpand: true,
    language: "zh-CN",
    port: 18080,
    uiFont: "default",
    uiFontCustom: "",
    uiFontFallback:
      "Microsoft YaHei UI, PingFang SC, Noto Sans CJK SC, sans-serif",
    iconLibrary: "auto",
    performanceMode: false,
    toastPosition: "bottom-right",
  });

  static FIXED_ACCENT = "#006eca";

  static TOAST_POSITIONS = new Set(["bottom-right", "top-right"]);

  static GENERIC_FONT_FAMILIES = new Set([
    "serif",
    "sans-serif",
    "monospace",
    "cursive",
    "fantasy",
    "system-ui",
    "ui-serif",
    "ui-sans-serif",
    "ui-monospace",
    "ui-rounded",
    "emoji",
    "math",
    "fangsong",
  ]);

  static UI_FONTS = Object.freeze({
    default:
      "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    yahei:
      "'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', 'Segoe UI', sans-serif",
    system:
      "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', 'Noto Sans CJK SC', sans-serif",
  });

  static resolveAccentColor(sceneAccent) {
    const manager = window.preferencesManager;
    if (manager && manager.preferences.followThemeColor === false) {
      return PreferencesManager.FIXED_ACCENT;
    }
    return sceneAccent || PreferencesManager.FIXED_ACCENT;
  }

  constructor(apiService, configManager) {
    this.apiService = apiService;
    this.configManager = configManager;
    this.preferences = { ...PreferencesManager.DEFAULTS };
    this.serverInfo = { port: null, portManagedByEnv: false };
    this.loadFailed = false;
    this.updateQueue = Promise.resolve();
    this.restarting = false;
  }

  async load() {
    try {
      const result = await this.apiService.getPreferences();
      if (result && result.preferences) {
        this.preferences = {
          ...PreferencesManager.DEFAULTS,
          ...result.preferences,
        };
      }
      if (result && result.server) {
        this.serverInfo = {
          ...this.serverInfo,
          ...result.server,
        };
      }
      this.loadFailed = false;
    } catch (error) {
      prefsLog.warn("读取全局设置失败，使用默认值:", error.message);
      this.loadFailed = true;
    }
    return this.preferences;
  }

  get(key) {
    return this.preferences[key];
  }

  isAutoSaveEnabled() {
    return this.preferences.autoSave !== false;
  }

  static normalizeFontFamilyName(value) {
    return String(value || "")
      .replace(/[\u0000-\u001f\u007f{};]/g, "")
      .trim()
      .replace(/^['"]|['"]$/g, "")
      .replace(/\s+/g, " ");
  }

  static formatFontFamily(name) {
    const normalized = PreferencesManager.normalizeFontFamilyName(name);
    if (!normalized) return "";
    const lower = normalized.toLowerCase();
    if (PreferencesManager.GENERIC_FONT_FAMILIES.has(lower)) {
      return lower;
    }
    return `"${normalized.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }

  static parseFallbackFamilies(value) {
    return String(value || "")
      .split(",")
      .map((part) => PreferencesManager.normalizeFontFamilyName(part))
      .filter(Boolean);
  }

  getUiFontStack() {
    const uiFont = this.preferences.uiFont || "default";
    if (uiFont === "custom") {
      const main = PreferencesManager.formatFontFamily(
        this.preferences.uiFontCustom,
      );
      const fallback = PreferencesManager.parseFallbackFamilies(
        this.preferences.uiFontFallback,
      ).map((name) => PreferencesManager.formatFontFamily(name));
      if (!main && fallback.length === 0) {
        return PreferencesManager.UI_FONTS.default;
      }
      const families = [];
      if (main) families.push(main);
      families.push(...fallback);
      if (!families.includes("sans-serif")) families.push("sans-serif");
      return families.join(", ");
    }
    return (
      PreferencesManager.UI_FONTS[uiFont] ||
      PreferencesManager.UI_FONTS.default
    );
  }

  updateCustomFontControls() {
    const custom = (this.preferences.uiFont || "default") === "custom";
    const mainSection = document.getElementById(
      "pref-ui-font-custom-section",
    );
    const fallbackSection = document.getElementById(
      "pref-ui-font-fallback-section",
    );
    if (mainSection) mainSection.hidden = !custom;
    if (fallbackSection) fallbackSection.hidden = !custom;
  }

  getUiAccentColor(sceneAccent) {
    return PreferencesManager.resolveAccentColor(sceneAccent);
  }

  static normalizeToastPosition(value) {
    return PreferencesManager.TOAST_POSITIONS.has(value)
      ? value
      : "bottom-right";
  }

  apply() {
    const root = document.documentElement;
    root.style.setProperty("--config-ui-font", this.getUiFontStack());
    root.style.setProperty("--w10-font-family", this.getUiFontStack());
    root.dataset.uiFont = this.preferences.uiFont || "default";
    root.classList.toggle(
      "performance-mode",
      this.preferences.performanceMode === true,
    );

    const notificationManager =
      this.configManager && this.configManager.notificationManager;
    if (
      notificationManager &&
      typeof notificationManager.setPosition === "function"
    ) {
      notificationManager.setPosition(
        PreferencesManager.normalizeToastPosition(
          this.preferences.toastPosition,
        ),
      );
    }

    if (typeof ConfigApplier !== "undefined" && this.configManager.config) {
      ConfigApplier.applyThemeColor(this.configManager.config.themeColor);
    }

    if (typeof ConfigIconLibrary !== "undefined") {
      ConfigIconLibrary.applyPreference(this.preferences.iconLibrary);
    }

    this.updateThemeHint();
    window.dispatchEvent(
      new CustomEvent("config:preferenceschange", {
        detail: { ...this.preferences },
      }),
    );
  }

  syncControls() {
    const get = (id) => document.getElementById(id);
    const setToggle = (id, pressed) => {
      const el = get(id);
      if (!el) return;
      el.classList.toggle("active", pressed);
      el.setAttribute("aria-pressed", String(pressed));
      el.setAttribute("aria-checked", String(pressed));
    };

    setToggle("pref-follow-theme", this.preferences.followThemeColor !== false);
    setToggle("pref-auto-save", this.preferences.autoSave !== false);
    setToggle(
      "pref-sidebar-hover",
      this.preferences.sidebarHoverExpand !== false,
    );
    setToggle("pref-performance-mode", this.preferences.performanceMode === true);

    const delay = get("pref-auto-save-delay");
    if (delay && document.activeElement !== delay) {
      delay.value = (this.preferences.autoSaveDelayMs / 1000).toFixed(2);
    }
    const applyDelay = get("pref-scene-apply-delay");
    if (applyDelay && document.activeElement !== applyDelay) {
      applyDelay.value = (this.preferences.sceneApplyDelayMs / 1000).toFixed(2);
    }
    this.updateAutoSaveControls();

    const font = get("pref-ui-font");
    if (font) font.value = this.preferences.uiFont || "default";
    const customFont = get("pref-ui-font-custom");
    if (customFont && document.activeElement !== customFont) {
      customFont.value = this.preferences.uiFontCustom || "";
    }
    const fallbackFont = get("pref-ui-font-fallback");
    if (fallbackFont && document.activeElement !== fallbackFont) {
      fallbackFont.value = this.preferences.uiFontFallback || "";
    }
    this.updateCustomFontControls();
    const icons = get("pref-icon-library");
    if (icons) icons.value = this.preferences.iconLibrary || "auto";
    const language = get("pref-language");
    if (language) language.value = this.preferences.language || "zh-CN";
    const toastPosition = get("pref-toast-position");
    if (toastPosition) {
      toastPosition.value = PreferencesManager.normalizeToastPosition(
        this.preferences.toastPosition,
      );
    }

    this.syncPortControls();
  }

  updateAutoSaveControls() {
    const enabled = this.isAutoSaveEnabled();
    const details = document.getElementById("pref-auto-save-delay-details");
    if (details) {
      details.classList.toggle("collapsed", !enabled);
      details.setAttribute("aria-hidden", String(!enabled));
      if ("inert" in details) details.inert = !enabled;
    }
    const delay = document.getElementById("pref-auto-save-delay");
    if (delay) {
      delay.disabled = !enabled;
      delay.setAttribute("aria-disabled", String(!enabled));
      const numberWrap = delay.closest(".w10-number-input");
      if (numberWrap) {
        numberWrap.classList.toggle("w10-number-input--disabled", !enabled);
        numberWrap
          .querySelectorAll(".w10-number-input__spin-button")
          .forEach((spinButton) => {
            spinButton.disabled = !enabled;
          });
      }
    }
  }

  updateThemeHint() {
    const hint = document.getElementById("pref-follow-theme-hint");
    if (!hint) return;
    const sceneAccent =
      (this.configManager.config && this.configManager.config.themeColor) ||
      PreferencesManager.FIXED_ACCENT;
    hint.textContent =
      this.preferences.followThemeColor !== false
        ? `当前跟随 ${String(sceneAccent).toUpperCase()}；关闭后固定为 #006ECA。`
        : "已固定为 #006ECA。";
  }

  syncPortControls() {
    const input = document.getElementById("pref-port");
    const current = document.getElementById("pref-port-current");
    const hint = document.getElementById("pref-port-hint");
    const applyButton = document.getElementById("btn-apply-port");
    const managed = this.serverInfo.portManagedByEnv === true;
    if (applyButton && !this.restarting) {
      applyButton.disabled = managed;
    }

    if (input) {
      input.disabled = managed;
      if (
        document.activeElement !== input &&
        input.dataset.dirty !== "1"
      ) {
        input.value = String(this.preferences.port || 18080);
      }
    }
    if (current) {
      current.textContent = managed
        ? `服务端口由 PORT 环境变量管理，当前为 ${this.serverInfo.port}。`
        : `当前运行端口：${this.serverInfo.port || "—"}。`;
    }
    if (hint) {
      const preferred = Number(this.preferences.port) || 18080;
      hint.textContent = managed
        ? "环境变量优先，修改后需重启。"
        : preferred !== this.serverInfo.port
          ? `首选 ${preferred} 尚未应用；重启后生效，被占用时顺延。修改端口会改变 OBS 源 URL。`
          : "重启后生效；被占用时自动顺延，并显示实际端口。";
    }
  }

  notifyError(message) {
    if (
      this.configManager &&
      this.configManager.notificationManager
    ) {
      this.configManager.notificationManager.showSaveNotification(
        false,
        message,
        this.configManager.getUiAccentColor(),
      );
    }
  }

  /**
   * 保存部分设置；界面立即应用，失败时尽量回滚该字段。
   */
  update(updates) {
    if (!updates || typeof updates !== "object") return Promise.resolve(false);
    const previous = {};
    for (const key of Object.keys(updates)) {
      previous[key] = this.preferences[key];
    }
    this.preferences = { ...this.preferences, ...updates };
    this.apply();
    this.syncControls();
    if (this.configManager) this.configManager.onPreferencesChanged();

    const run = async () => {
      try {
        const result = await this.apiService.updatePreferences(updates);
        for (const key of Object.keys(updates)) {
          if (
            this.preferences[key] === updates[key] &&
            result.preferences &&
            Object.prototype.hasOwnProperty.call(result.preferences, key)
          ) {
            this.preferences[key] = result.preferences[key];
          }
        }
        if (result.server) {
          this.serverInfo = { ...this.serverInfo, ...result.server };
        }
        this.apply();
        this.syncControls();
        if (this.configManager) this.configManager.onPreferencesChanged();
        return true;
      } catch (error) {
        prefsLog.error("保存全局设置失败", error);
        for (const key of Object.keys(updates)) {
          if (this.preferences[key] === updates[key]) {
            this.preferences[key] = previous[key];
          }
        }
        this.apply();
        this.syncControls();
        if (this.configManager) this.configManager.onPreferencesChanged();
        this.notifyError("设置保存失败，已恢复原值");
        return false;
      }
    };

    const next = this.updateQueue.then(run, run);
    this.updateQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  bindControls() {
    const toggle = (id, key, beforeChange) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("click", async () => {
        if (el.dataset.busy === "1") return;
        el.dataset.busy = "1";
        try {
          const next = !el.classList.contains("active");
          if (beforeChange) await beforeChange(next);
          await this.update({ [key]: next });
        } finally {
          delete el.dataset.busy;
        }
      });
    };

    toggle("pref-follow-theme", "followThemeColor");
    toggle("pref-auto-save", "autoSave", async (next) => {
      // 关闭自动保存前先落盘已经排队的修改
      if (!next && this.configManager) {
        await this.configManager.flushPendingSave({ interactive: false });
      }
    });
    toggle("pref-sidebar-hover", "sidebarHoverExpand");
    toggle("pref-performance-mode", "performanceMode");

    const delay = document.getElementById("pref-auto-save-delay");
    if (delay) {
      const applyDelay = async () => {
        const seconds = Number(delay.value);
        if (!Number.isFinite(seconds)) {
          delay.value = (this.preferences.autoSaveDelayMs / 1000).toFixed(2);
          return;
        }
        const clamped = Math.min(10, Math.max(0.25, seconds));
        const ms = Math.round(clamped * 1000);
        delay.value = (ms / 1000).toFixed(2);
        if (ms !== this.preferences.autoSaveDelayMs) {
          await this.update({ autoSaveDelayMs: ms });
          if (this.configManager) this.configManager.onAutoSaveDelayChanged();
        }
      };
      delay.addEventListener("change", () => void applyDelay());
      delay.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          delay.blur();
        }
      });
    }

    const applyDelay = document.getElementById("pref-scene-apply-delay");
    if (applyDelay) {
      const applyDelayValue = async () => {
        const seconds = Number(applyDelay.value);
        if (!Number.isFinite(seconds)) {
          applyDelay.value = (
            this.preferences.sceneApplyDelayMs / 1000
          ).toFixed(2);
          return;
        }
        const clamped = Math.min(10, Math.max(0, seconds));
        const ms = Math.round(clamped * 1000);
        applyDelay.value = (ms / 1000).toFixed(2);
        if (ms !== this.preferences.sceneApplyDelayMs) {
          await this.update({ sceneApplyDelayMs: ms });
        }
      };
      applyDelay.addEventListener("change", () => void applyDelayValue());
      applyDelay.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          applyDelay.blur();
        }
      });
    }

    const font = document.getElementById("pref-ui-font");
    if (font) {
      font.addEventListener("change", () => {
        void this.update({ uiFont: font.value });
      });
    }

    const bindCustomFontInput = (id, key) => {
      const input = document.getElementById(id);
      if (!input) return;
      input.addEventListener("change", () => {
        const value = input.value.trim();
        input.value = value;
        if (value !== (this.preferences[key] || "")) {
          void this.update({ [key]: value });
        }
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          input.blur();
        }
      });
    };
    bindCustomFontInput("pref-ui-font-custom", "uiFontCustom");
    bindCustomFontInput("pref-ui-font-fallback", "uiFontFallback");

    const icons = document.getElementById("pref-icon-library");
    if (icons) {
      icons.addEventListener("change", () => {
        void this.update({ iconLibrary: icons.value });
      });
    }

    const language = document.getElementById("pref-language");
    if (language) {
      language.addEventListener("change", () => {
        void this.update({ language: language.value });
      });
    }

    const toastPosition = document.getElementById("pref-toast-position");
    if (toastPosition) {
      toastPosition.addEventListener("change", async () => {
        const value = PreferencesManager.normalizeToastPosition(
          toastPosition.value,
        );
        const current = PreferencesManager.normalizeToastPosition(
          this.preferences.toastPosition,
        );
        if (value === current) return;
        const saved = await this.update({ toastPosition: value });
        if (!saved) return;
        const notificationManager =
          this.configManager && this.configManager.notificationManager;
        if (
          notificationManager &&
          typeof notificationManager.showToastPositionNotification ===
            "function"
        ) {
          notificationManager.showToastPositionNotification(
            value,
            this.getUiAccentColor(),
          );
        }
      });
    }

    const portInput = document.getElementById("pref-port");
    const applyPort = document.getElementById("btn-apply-port");
    if (portInput && applyPort) {
      portInput.addEventListener("input", () => {
        portInput.dataset.dirty = "1";
      });
      applyPort.addEventListener("click", () => {
        void this.savePortAndRestart(portInput);
      });
      portInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          void this.savePortAndRestart(portInput);
        }
      });
    }
  }

  async savePortAndRestart(portInput) {
    if (this.restarting || this.serverInfo.portManagedByEnv) return;
    const port = Number(portInput.value);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      this.notifyError("端口号必须是 1024 到 65535 之间的整数");
      portInput.focus();
      return;
    }

    const button = document.getElementById("btn-apply-port");
    const status = document.getElementById("pref-port-status");
    const setStatus = (text, tone = "") => {
      if (!status) return;
      status.textContent = text;
      status.dataset.tone = tone;
    };

    // 自动保存关闭时，先询问未保存修改如何处理
    if (this.configManager) {
      const saved = await this.configManager.flushPendingSave();
      if (!saved) {
        if (this.configManager.lastFlushReason !== "cancelled") {
          this.notifyError("当前配置保存失败，已取消重启");
        }
        return;
      }
    }

    this.restarting = true;
    if (button) button.disabled = true;
    setStatus("正在保存端口并重启服务…");

    try {
      if (port !== this.preferences.port) {
        const saved = await this.update({ port });
        if (!saved) {
          setStatus("端口保存失败", "error");
          return;
        }
      }

      try {
        await this.apiService.restartServer();
      } catch (error) {
        prefsLog.warn("重启请求已发出，但连接可能提前关闭:", error.message);
      }

      setStatus("服务正在重启，等待新端口就绪…");
      await new Promise((resolve) => window.setTimeout(resolve, 1300));

      const foundPort = await this.waitForServer(port);
      if (!foundPort) {
        setStatus(
          "服务未在预期时间内恢复。请检查启动窗口，或重新启动服务后打开配置页。",
          "error",
        );
        return;
      }

      const protocol = window.location.protocol;
      const hostname = window.location.hostname || "localhost";
      window.location.href = `${protocol}//${hostname}:${foundPort}/config/settings?restarted=1`;
    } finally {
      this.restarting = false;
      if (button) button.disabled = false;
    }
  }

  async probePort(port) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 700);
    try {
      const protocol = window.location.protocol;
      const hostname = window.location.hostname || "localhost";
      await fetch(`${protocol}//${hostname}:${port}/api/version`, {
        mode: "no-cors",
        cache: "no-store",
        signal: controller.signal,
      });
      return true;
    } catch (error) {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }

  async waitForServer(preferredPort) {
    const candidates = [];
    for (
      let offset = 0;
      offset < 10 && preferredPort + offset <= 65535;
      offset += 1
    ) {
      candidates.push(preferredPort + offset);
    }
    for (let attempt = 0; attempt < 24; attempt += 1) {
      for (const port of candidates) {
        if (await this.probePort(port)) return port;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 700));
    }
    return null;
  }
}
