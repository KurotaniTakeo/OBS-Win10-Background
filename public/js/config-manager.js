/**
 * 配置管理器 - 处理所有配置项
 * 配置文件存储在 config.json 中，通过后端 API 读写
 */

const configLog = ObsLog.scope("config");

class ConfigManager {
  constructor() {
    this.config = null;
    const hasWindow = typeof window !== "undefined" && window.location;
    const isHttp =
      hasWindow &&
      (window.location.protocol === "http:" ||
        window.location.protocol === "https:");
    const apiBaseUrl = isHttp
      ? `${window.location.origin}/api`
      : "http://localhost:18080/api";

    this.apiService = new ApiService(apiBaseUrl);
    this.notificationManager = new NotificationManager();
    this.preferencesManager = new PreferencesManager(
      this.apiService,
      this,
    );
    window.preferencesManager = this.preferencesManager;
    this.saveCooldownMs = 250;
    this.applyCooldownMs = 250;
    this.lastFlushReason = null;
    this.pendingSaveTimer = null;
    this.pendingApplyTimer = null;
    this.lastEditAt = 0;
    this.saveStatus = "saved";
    this.applyStatus = "applied";
    this.lastSavedAt = null;
    this.lastAppliedAt = null;
    this.currentProfileId = "default";
    this.editRevision = 0;
    this.savedRevision = 0;
    this.appliedRevision = 0;
    this.saveQueue = null;
    this.applyQueue = null;
    this.loadFailed = false;
    this.updateInProgress = false;

    this.defaultConfig = {
      isFirstLaunch: true,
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
      widgets: WidgetUtils.createDefaultWidgets(),
    };
    this.profileWidgets = WidgetUtils.normalizeWidgets(
      this.defaultConfig.widgets,
    );
    this.globalWidgets = WidgetUtils.normalizeGlobalWidgets(undefined);
    this.platform = "";
    this.init();
  }

  async init() {
    await Promise.all([this.loadConfig(), this.preferencesManager.load()]);
    this.saveCooldownMs = this.getAutoSaveDelayMs();
    this.applyCooldownMs = this.getSceneApplyDelayMs();

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        void this.setupUI();
      });
    } else {
      await this.setupUI();
    }
  }

  revealConfigUI() {
    if (window.__configRevealTimer) {
      window.clearTimeout(window.__configRevealTimer);
      window.__configRevealTimer = null;
    }
    document.documentElement.classList.remove("config-pending");
  }

  async setupUI() {
    try {
      if (typeof PageRouter !== "undefined") {
        this.pageRouter = new PageRouter();
        this.pageRouter.init();
      }
      const eventBinder = new EventBinder(this);
      this.iconPicker = eventBinder.iconPicker;
      eventBinder.bindConfigEvents();
      eventBinder.bindProfileEvents();
      this.preferencesManager.bindControls();
      this.bindManualSaveGuard();
      await this.loadAppVersion();
      if (typeof WidgetsConfigUI !== "undefined") {
        this.widgetsUI = new WidgetsConfigUI(this);
        this.widgetsUI.init();
      }
      this.syncUIFromConfig();
      ConfigApplier.applyConfig(this.config);
      this.preferencesManager.apply();
      this.preferencesManager.syncControls();
      this.refreshStatusUi();
      this.initConfigShortcut();
      window.addEventListener("pagehide", () => this.flushOnPageClose());
      await Promise.allSettled([this.loadProfileList()]);
      if (typeof PreviewPanel !== "undefined") {
        this.previewPanel = new PreviewPanel(this);
        this.previewPanel.init();
      }
    } finally {
      this.revealConfigUI();
    }
    this.checkFirstLaunch();
    if (this.loadFailed) {
      this.notificationManager.showSaveNotification(
        false,
        "无法连接配置服务器，当前显示默认配置",
        this.getUiAccentColor(),
      );
    }
  }

  async loadAppVersion() {
    try {
      const versionInfo = await this.apiService.getVersion();
      this.applyVersionInfo(versionInfo);
    } catch (error) {
      configLog.warn("加载版本信息失败:", error.message);
    }
  }

  applyVersionInfo(versionInfo) {
    if (!versionInfo) return;
    if (typeof versionInfo.platform === "string" && versionInfo.platform) {
      const changed = versionInfo.platform !== this.platform;
      this.platform = versionInfo.platform;
      if (
        changed &&
        this.widgetsUI &&
        typeof this.widgetsUI.applyOopzPlatform === "function"
      ) {
        this.widgetsUI.applyOopzPlatform(this.platform);
      }
    }
    if (versionInfo.version) {
      const versionLabel = document.getElementById("app-version");
      if (versionLabel) {
        versionLabel.textContent = versionInfo.version;
      }
    }
  }

  normalizeConfig(loadedConfig) {
    const loaded =
      loadedConfig && typeof loadedConfig === "object"
        ? { ...loadedConfig }
        : {};
    const rawGlobalWidgets = loaded.globalWidgets;
    delete loaded.globalWidgets;
    const config = { ...this.defaultConfig, ...loaded };
    const visibilitySource =
      loadedConfig && loadedConfig.titleBarButtonVisibility
        ? loadedConfig
        : {
            titleBarButtons:
              loadedConfig && typeof loadedConfig.titleBarButtons === "string"
                ? loadedConfig.titleBarButtons
                : undefined,
          };
    config.titleBarButtonVisibility =
      ConfigApplier.resolveTitleBarButtonVisibility(visibilitySource);
    config.titleBarButtons = ConfigApplier.buildTitleBarButtonsString(
      config.titleBarButtonVisibility,
    );
    config.titleBarMaximized = config.titleBarMaximized === true;
    const titleSize = Number(config.windowTitleFontSize);
    config.windowTitleFontSize =
      Number.isFinite(titleSize) && titleSize > 0
        ? Math.min(32, Math.max(8, titleSize))
        : 20;
    const navActive = Number(config.navActiveIndex);
    config.navActiveIndex =
      config.navActiveIndex !== null &&
      config.navActiveIndex !== "" &&
      Number.isInteger(navActive) &&
      navActive >= 0
        ? navActive
        : -1;
    const rawProfileWidgets =
      loadedConfig &&
      Object.prototype.hasOwnProperty.call(loadedConfig, "widgets")
        ? loadedConfig.widgets
        : this.defaultConfig.widgets;
    this.profileWidgets = WidgetUtils.normalizeWidgets(rawProfileWidgets);
    this.globalWidgets = WidgetUtils.normalizeGlobalWidgets(rawGlobalWidgets);
    config.widgets = WidgetUtils.resolveWidgets(
      this.profileWidgets,
      this.globalWidgets,
    );
    return config;
  }

  /**
   * 将当前生效的组件设置按 useGlobal 拆分回档案私有层与全局层。
   * 开启全局的组件：编辑只更新全局层，档案原有私有设置保持不变（仅同步启用开关）。
   */
  syncWidgetLayersFromEffective() {
    const effective = WidgetUtils.normalizeWidgets(
      this.config && this.config.widgets,
    );
    this.config.widgets = effective;
    const profile = WidgetUtils.normalizeWidgets(this.profileWidgets || {});
    const global = WidgetUtils.normalizeGlobalWidgets(this.globalWidgets);

    WidgetUtils.WIDGET_IDS.forEach((id) => {
      const eff = effective[id];
      if (eff.useGlobal === true) {
        global[id] = WidgetUtils.stripWidgetForGlobal(id, eff);
        const stored = profile[id];
        stored.useGlobal = true;
        if (id !== "statusCards") stored.enabled = eff.enabled === true;
        profile[id] = stored;
      } else {
        profile[id] = WidgetUtils.normalizeWidgetById(id, {
          ...eff,
          useGlobal: false,
        });
      }
    });

    this.profileWidgets = profile;
    this.globalWidgets = WidgetUtils.normalizeGlobalWidgets(global);
  }

  getWidgetUseGlobal(id) {
    return !!(
      this.config &&
      this.config.widgets &&
      this.config.widgets[id] &&
      this.config.widgets[id].useGlobal
    );
  }

  setWidgetUseGlobal(id, useGlobal) {
    if (WidgetUtils.WIDGET_IDS.indexOf(id) < 0) return;
    this.syncWidgetLayersFromEffective();
    const next = !!useGlobal;
    const profileWidget = this.profileWidgets[id];
    profileWidget.useGlobal = next;
    this.profileWidgets[id] = profileWidget;
    if (next) {
      this.config.widgets[id] = WidgetUtils.resolveWidget(
        id,
        profileWidget,
        this.globalWidgets[id],
      );
    } else {
      this.config.widgets[id] = WidgetUtils.normalizeWidgetById(id, {
        ...profileWidget,
        useGlobal: false,
      });
    }
  }

  applyCurrentWidgetToGlobal(id) {
    if (WidgetUtils.WIDGET_IDS.indexOf(id) < 0) return;
    this.syncWidgetLayersFromEffective();
    const effective = this.config.widgets[id];
    this.globalWidgets[id] = WidgetUtils.stripWidgetForGlobal(id, effective);
  }

  applyGlobalWidgetToProfile(id) {
    if (WidgetUtils.WIDGET_IDS.indexOf(id) < 0) return;
    this.syncWidgetLayersFromEffective();
    const effective = this.config.widgets[id];
    this.profileWidgets[id] = WidgetUtils.normalizeWidgetById(id, {
      ...effective,
      useGlobal: true,
    });
  }

  buildConfigSavePayload() {
    this.syncWidgetLayersFromEffective();
    const config = JSON.parse(JSON.stringify(this.config || {}));
    config.widgets = JSON.parse(JSON.stringify(this.profileWidgets));
    const globalWidgets = JSON.parse(JSON.stringify(this.globalWidgets));
    return { config, globalWidgets };
  }

  loadProfileState(data) {
    this.config = this.normalizeConfig(data);
    this.savedState = this.buildConfigSavePayload();
    this.editRevision = 0;
    this.savedRevision = 0;
    this.appliedRevision = 0;
    this.saveStatus = "saved";
    this.applyStatus = "applied";
  }

  markApplyPending() {
    this.appliedRevision = -1;
    this.applyStatus = "pending";
    this.lastEditAt = Date.now();
    this.refreshStatusUi();
    this.startApplyTimer();
  }

  renderProfileState() {
    ConfigApplier.applyConfig(this.config);
    this.syncUIFromConfig();
    this.preferencesManager.apply();
    this.refreshStatusUi();
    this.previewPanel?.tick();
  }

  async loadConfig() {
    try {
      const loadedConfig = await this.apiService.loadConfig();
      this.loadProfileState(loadedConfig);
      this.currentProfileId = this.apiService.lastProfileId || "default";
      this.loadFailed = false;
      return this.config;
    } catch (error) {
      configLog.warn("无法从服务器加载配置，使用默认配置:", error.message);
      this.loadFailed = true;
      this.loadProfileState(null);
      return this.config;
    }
  }

  isAutoSaveEnabled() {
    return this.preferencesManager.isAutoSaveEnabled();
  }

  getAutoSaveDelayMs() {
    const delay = Number(this.preferencesManager.get("autoSaveDelayMs"));
    return Number.isFinite(delay) && delay >= 250 ? delay : 250;
  }

  getSceneApplyDelayMs() {
    const delay = Number(this.preferencesManager.get("sceneApplyDelayMs"));
    if (!Number.isFinite(delay) || delay < 0) return 250;
    return Math.min(10000, delay);
  }

  getUiAccentColor() {
    const sceneAccent = this.config ? this.config.themeColor : "#006eca";
    return this.preferencesManager.getUiAccentColor(sceneAccent);
  }

  hasUnsavedChanges() {
    return (
      this.editRevision !== this.savedRevision ||
      this.saveStatus === "pending" ||
      this.saveStatus === "error"
    );
  }

  hasUnappliedChanges() {
    return (
      this.editRevision !== this.appliedRevision ||
      this.applyStatus === "pending" ||
      this.applyStatus === "applying" ||
      this.applyStatus === "error"
    );
  }

  refreshStatusUi() {
    this.updateSaveUi();
    if (this.previewPanel && typeof this.previewPanel.refreshSummary === "function") {
      this.previewPanel.refreshSummary();
    }
  }

  onPreferencesChanged() {
    this.saveCooldownMs = this.getAutoSaveDelayMs();
    if (this.pendingSaveTimer) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }
    if (
      this.isAutoSaveEnabled() &&
      this.saveStatus === "pending" &&
      this.hasUnsavedChanges()
    ) {
      this.startAutoSaveTimer();
    }

    const nextApplyDelay = this.getSceneApplyDelayMs();
    const applyDelayChanged = nextApplyDelay !== this.applyCooldownMs;
    this.applyCooldownMs = nextApplyDelay;
    if (applyDelayChanged && this.pendingApplyTimer) {
      const remaining = Math.max(
        0,
        this.lastEditAt + this.applyCooldownMs - Date.now(),
      );
      this.startApplyTimer(remaining);
    }
    this.refreshStatusUi();
  }

  onAutoSaveDelayChanged() {
    this.saveCooldownMs = this.getAutoSaveDelayMs();
    if (this.pendingSaveTimer && this.isAutoSaveEnabled()) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
      this.startAutoSaveTimer();
    }
  }

  updateSaveUi() {
    const wrapper = document.getElementById("config-topbar-save");
    const button = document.getElementById("btn-save-topbar");
    const label = document.getElementById("btn-save-topbar-text");
    if (!button) return;
    const manual = !this.isAutoSaveEnabled();
    if (wrapper) {
      wrapper.classList.toggle("is-visible", manual);
      wrapper.setAttribute("aria-hidden", String(!manual));
    }
    button.tabIndex = manual ? 0 : -1;
    const dirty = this.hasUnsavedChanges();
    const saving = this.saveStatus === "saving";
    button.disabled = saving;
    button.classList.toggle("is-dirty", manual && dirty);
    if (label) {
      label.textContent = saving
        ? "保存中…"
        : manual && dirty
          ? "保存更改"
          : "保存";
    }
    button.setAttribute(
      "aria-label",
      manual && dirty ? "保存更改" : "保存配置",
    );
  }

  bindManualSaveGuard() {
    window.addEventListener("beforeunload", (event) => {
      if (!this.isAutoSaveEnabled() && this.hasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
  }

  async saveConfig(options = {}) {
    if (this.pendingSaveTimer) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }

    const revision = this.editRevision;
    const profileId = this.currentProfileId || "default";
    const { config: configToSave, globalWidgets } =
      this.buildConfigSavePayload();
    const { showNotification = true } = options;

    this.saveStatus = "saving";
    this.refreshStatusUi();

    const run = async () => {
      try {
        await this.apiService.saveConfig(configToSave, profileId, {
          globalWidgets,
        });
        this.lastSavedAt = new Date();
        this.savedState = { config: configToSave, globalWidgets };
        this.savedRevision = revision;
        if (revision === this.editRevision) {
          this.saveStatus = "saved";
        }
        this.refreshStatusUi();

        if (showNotification) {
          this.notificationManager.showSaveNotification(
            true,
            "配置已保存到 config.json",
            this.getUiAccentColor(),
          );
        }
        return true;
      } catch (error) {
        configLog.error("配置保存失败", error);
        if (revision === this.editRevision) {
          this.saveStatus = "error";
        }
        this.refreshStatusUi();
        if (showNotification) {
          this.notificationManager.showSaveNotification(
            false,
            "配置保存失败，请确保服务器正在运行后重试",
            this.getUiAccentColor(),
          );
        }
        return false;
      }
    };

    const next = (this.saveQueue || Promise.resolve(true)).then(run, run);
    this.saveQueue = next;
    next.finally(() => {
      if (this.saveQueue === next) {
        this.saveQueue = null;
      }
    });
    return next;
  }

  startAutoSaveTimer() {
    if (this.pendingSaveTimer) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }
    this.pendingSaveTimer = setTimeout(() => {
      this.pendingSaveTimer = null;
      this.saveConfig({ showNotification: true });
    }, this.saveCooldownMs);
  }

  startApplyTimer(delay = this.applyCooldownMs) {
    if (this.pendingApplyTimer) {
      clearTimeout(this.pendingApplyTimer);
      this.pendingApplyTimer = null;
    }
    const wait = Number.isFinite(delay)
      ? Math.max(0, delay)
      : this.applyCooldownMs;
    this.pendingApplyTimer = setTimeout(() => {
      this.pendingApplyTimer = null;
      this.applyConfig({ showNotification: true });
    }, wait);
  }

  async cancelPendingApply() {
    if (this.pendingApplyTimer) {
      clearTimeout(this.pendingApplyTimer);
      this.pendingApplyTimer = null;
    }
    if (this.applyQueue) {
      await this.applyQueue.catch(() => false);
    }
  }

  applyConfig(options = {}) {
    if (this.pendingApplyTimer) {
      clearTimeout(this.pendingApplyTimer);
      this.pendingApplyTimer = null;
    }

    const revision = this.editRevision;
    const profileId = this.currentProfileId || "default";
    const { config: configToApply, globalWidgets } =
      this.buildConfigSavePayload();
    const { showNotification = true } = options;

    this.applyStatus = "applying";
    this.refreshStatusUi();

    const run = async () => {
      try {
        await this.apiService.applyConfig(configToApply, profileId, {
          globalWidgets,
        });
        this.lastAppliedAt = new Date();
        if (revision === this.editRevision) {
          this.appliedRevision = revision;
          this.applyStatus = "applied";
        }
        this.refreshStatusUi();
        return true;
      } catch (error) {
        configLog.error("配置应用失败", error);
        if (revision === this.editRevision) {
          this.applyStatus = "error";
        }
        this.refreshStatusUi();
        if (showNotification) {
          this.notificationManager.showSaveNotification(
            false,
            "配置应用到 OBS 失败，请确保服务器正在运行后重试",
            this.getUiAccentColor(),
          );
        }
        return false;
      }
    };

    const next = (this.applyQueue || Promise.resolve(true)).then(run, run);
    this.applyQueue = next;
    next.finally(() => {
      if (this.applyQueue === next) {
        this.applyQueue = null;
      }
    });
    return next;
  }

  scheduleSaveConfig() {
    if (this.pendingSaveTimer) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }

    this.editRevision += 1;
    this.lastEditAt = Date.now();
    this.saveStatus = "pending";
    this.applyStatus = "pending";
    this.refreshStatusUi();

    if (this.isAutoSaveEnabled()) {
      this.startAutoSaveTimer();
    }
    this.startApplyTimer();
  }

  /**
   * 立即保存尚未落盘的编辑；用于切换/复制/删除配置前，避免草稿丢失。
   * 自动保存关闭时会询问保存、放弃或取消。
   * @param {Object} [options]
   * @returns {Promise<boolean>} 是否继续后续操作
   */
  async flushPendingSave(options = {}) {
    const { interactive = true } = options;
    this.lastFlushReason = null;

    if (this.pendingSaveTimer) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }

    if (this.saveQueue) {
      await this.saveQueue.catch(() => false);
    }

    if (!this.hasUnsavedChanges()) return true;

    if (!this.isAutoSaveEnabled()) {
      if (!interactive) {
        this.lastFlushReason = "cancelled";
        return false;
      }
      const choice = await DialogManager.showUnsavedChangesDialog({
        themeColor: this.getUiAccentColor(),
      });
      if (choice === "cancel") {
        this.lastFlushReason = "cancelled";
        return false;
      }
      if (choice === "discard") {
        await this.discardUnsavedChanges();
        this.lastFlushReason = "discarded";
        return true;
      }
    }

    const saved = await this.saveConfig({ showNotification: false });
    this.lastFlushReason = saved ? "saved" : "error";
    return saved;
  }

  async discardUnsavedChanges() {
    if (this.pendingSaveTimer) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }
    await this.cancelPendingApply();

    const needsRevert =
      this.appliedRevision !== this.savedRevision ||
      this.applyStatus === "applying" ||
      this.applyStatus === "error";

    const { config, globalWidgets } = this.savedState;
    this.config = this.normalizeConfig(structuredClone({ ...config, globalWidgets }));
    this.editRevision = this.savedRevision;
    this.saveStatus = "saved";

    if (needsRevert) {
      this.applyStatus = "applying";
      this.refreshStatusUi();
      try {
        await this.apiService.revertAppliedConfig();
        this.appliedRevision = this.savedRevision;
        this.applyStatus = "applied";
        this.lastAppliedAt = new Date();
      } catch (error) {
        configLog.error("回滚已应用配置失败", error);
        this.applyStatus = "error";
      }
    } else {
      this.applyStatus = "applied";
    }
    this.renderProfileState();
  }

  flushOnPageClose() {
    const profileId = this.currentProfileId || "default";
    const autoSaveEnabled = this.isAutoSaveEnabled();

    if (autoSaveEnabled) {
      if (this.pendingSaveTimer) {
        clearTimeout(this.pendingSaveTimer);
        this.pendingSaveTimer = null;
        try {
          const { config: configToSave, globalWidgets } =
            this.buildConfigSavePayload();
          this.apiService
            .saveConfig(configToSave, profileId, {
              globalWidgets,
              keepalive: true,
            })
            .catch(() => {});
        } catch (error) {
          // ignore unload save errors
        }
      }
      if (this.pendingApplyTimer || this.hasUnappliedChanges()) {
        if (this.pendingApplyTimer) {
          clearTimeout(this.pendingApplyTimer);
          this.pendingApplyTimer = null;
        }
        try {
          const { config: configToApply, globalWidgets } =
            this.buildConfigSavePayload();
          this.apiService
            .applyConfig(configToApply, profileId, {
              globalWidgets,
              keepalive: true,
            })
            .catch(() => {});
        } catch (error) {
          // ignore unload apply errors
        }
      }
      return;
    }

    if (this.pendingApplyTimer) {
      clearTimeout(this.pendingApplyTimer);
      this.pendingApplyTimer = null;
    }
    if (this.hasUnsavedChanges()) {
      this.apiService.revertAppliedConfig({ keepalive: true }).catch(() => {});
      return;
    }
    if (this.hasUnappliedChanges()) {
      try {
        const { config: configToApply, globalWidgets } =
          this.buildConfigSavePayload();
        this.apiService
          .applyConfig(configToApply, profileId, {
            globalWidgets,
            keepalive: true,
          })
          .catch(() => {});
      } catch (error) {
        // ignore unload apply errors
      }
    }
  }

  async checkFirstLaunch() {
    if (this.config.isFirstLaunch === true) {
      configLog.debug("首次启动，显示帮助提示");
      await DialogManager.showFirstLaunchModal(async () => {
        this.config.isFirstLaunch = false;
        await this.saveConfig({ showNotification: false });
      });
    }
  }

  async checkForUpdates({ manual = false } = {}) {
    try {
      const versionInfo = await this.apiService.getVersion();
      if (!versionInfo || !versionInfo.version) {
        if (manual) {
          this.notificationManager.showUpdateStatusNotification({
            title: "检测失败",
            message: "无法获取版本信息，请检查服务器",
            themeColor: this.getUiAccentColor(),
            isError: true,
          });
        }
        return;
      }

      this.applyVersionInfo(versionInfo);

      const themeColor = this.getUiAccentColor();

      const result = await this.apiService.checkUpdate();

      if (result?.success && result?.hasUpdate) {
        const shouldUpdate = await DialogManager.showUpdateConfirmDialog({
          currentVersion: result.currentVersion,
          latestVersion: result.latestVersion,
          releaseUrl: result.releaseUrl,
          themeColor,
        });
        if (shouldUpdate) {
          await this.applyUpdate({
            latestVersion: result.latestVersion,
          });
        }
      }

      if (manual) {
        if (result?.success && !result?.hasUpdate) {
          this.notificationManager.showUpdateStatusNotification({
            title: "已是最新",
            message: `当前版本 ${result.currentVersion} 已是最新版本`,
            themeColor,
          });
        } else if (!result?.success) {
          if (!result?.noRelease) {
            this.notificationManager.showUpdateStatusNotification({
              title: "检测失败",
              message: result?.message || "无法连接更新服务，请稍后再试",
              themeColor,
              isError: true,
            });
          } else {
            this.notificationManager.showUpdateStatusNotification({
              title: "暂无更新",
              message: "仓库暂无可用更新",
              themeColor,
            });
          }
        } else if (result?.hasUpdate) {
          this.notificationManager.showUpdateStatusNotification({
            title: "发现新版本",
            message: `当前 ${result.currentVersion} → 最新 ${result.latestVersion}`,
            themeColor,
          });
        }
      }
    } catch (error) {
      configLog.warn("更新检查异常:", error.message);
      if (manual) {
        this.notificationManager.showUpdateStatusNotification({
          title: "检测失败",
          message: error.message || "更新检查异常，请稍后再试",
          themeColor: this.config?.themeColor || "#006eca",
          isError: true,
        });
      }
    }
  }

  async applyUpdate({ latestVersion }) {
    if (this.updateInProgress) return;
    this.updateInProgress = true;

    const themeColor = this.getUiAccentColor();

    try {
      if (!(await this.flushPendingSave())) {
        if (this.lastFlushReason === "error") {
          this.notificationManager.showSaveNotification(false, "配置保存失败，已取消更新", themeColor);
        }
        return;
      }
      this.notificationManager.showUpdateStatusNotification({
        title: "正在更新",
        message: "正在下载并应用更新，请稍候...",
        themeColor,
      });

      await this.apiService.applyUpdate();

      this.notificationManager.showUpdateStatusNotification({
        title: "更新完成",
        message: `已更新到 ${latestVersion || "最新"}，服务器即将重启`,
        themeColor,
      });

      setTimeout(() => {
        window.location.reload();
      }, 4000);
    } catch (error) {
      configLog.error("更新应用失败", error);
      this.notificationManager.showUpdateStatusNotification({
        title: "更新失败",
        message: error.message || "更新应用失败，请稍后再试",
        themeColor,
        isError: true,
      });
    } finally {
      this.updateInProgress = false;
    }
  }


  async resetToDefaultConfig() {
    try {
      if (this.pendingSaveTimer) {
        clearTimeout(this.pendingSaveTimer);
        this.pendingSaveTimer = null;
      }
      if (this.saveQueue) {
        await this.saveQueue.catch(() => false);
      }
      await this.cancelPendingApply();

      await this.apiService.resetConfig();

      await this.loadConfig();
      await this.loadProfileList();
      this.lastSavedAt = new Date();
      this.renderProfileState();
      this.updateProfileButtonStates();
      this.markApplyPending();
      this.notificationManager.showSaveNotification(
        true,
        "配置已恢复为默认值",
        this.getUiAccentColor(),
      );
    } catch (error) {
      configLog.error("恢复配置失败", error);
      if (this.hasUnappliedChanges() && !this.pendingApplyTimer) {
        this.lastEditAt = Date.now();
        this.startApplyTimer();
      }
      this.notificationManager.showSaveNotification(
        false,
        "恢复配置失败，请检查服务器",
        this.getUiAccentColor(),
      );
    }
  }

  initConfigShortcut() {
    window.addEventListener(
      "keydown",
      (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === "s") {
          e.preventDefault();
          this.saveConfig({ showNotification: true });
          return;
        }
      },
      true,
    );

    configLog.debug("已绑定保存快捷键: Ctrl+S / Cmd+S");
  }

  get(key) {
    return this.config[key];
  }

  set(key, value) {
    this.config[key] = value;
    ConfigApplier.applyConfig(this.config);
    this.scheduleSaveConfig();
  }

  syncUIFromConfig() {
    const c = this.config;
    const get = (id) => document.getElementById(id);

    const fontFamily = get("font-family");
    if (fontFamily) fontFamily.value = c.fontFamily || "";

    const themeColor = get("theme-color");
    if (themeColor) themeColor.value = c.themeColor || "#006eca";
    const themeColorValue = get("theme-color-value");
    if (themeColorValue) {
      const themeFormat = get("theme-color-toggle")?.dataset.format || "hex";
      themeColorValue.value = this.formatColorValue(
        c.themeColor || "#006eca",
        themeFormat,
      );
    }

    const sidebarBgColor = get("sidebar-bg-color");
    if (sidebarBgColor) {
      sidebarBgColor.value = ColorUtils.rgbToHex(c.sidebarBgColor || "#1a1a1a");
    }
    const sidebarBgColorValue = get("sidebar-bg-color-value");
    if (sidebarBgColorValue) {
      const sidebarFormat =
        get("sidebar-bg-color-toggle")?.dataset.format || "hex";
      sidebarBgColorValue.value = this.formatColorValue(
        ColorUtils.rgbToHex(c.sidebarBgColor || "#1a1a1a"),
        sidebarFormat,
      );
    }

    if (this.iconPicker) {
      this.iconPicker.syncSingleFromConfig("logo-icon-picker", c.logoIcon || "");
      this.iconPicker.syncArrangerFromConfig(
        "nav-icons-arranger",
        c.navIconsBlack || "",
        c.navActiveIndex,
      );
      this.iconPicker.syncSingleFromConfig("bottom-icon-picker", c.bottomIcon || "");
    }

    const titlebarButtonVisibility =
      ConfigApplier.resolveTitleBarButtonVisibility(c);
    document
      .querySelectorAll(".titlebar-button-toggle")
      .forEach((toggle) => {
        const key = toggle.dataset.button;
        const active = !!titlebarButtonVisibility[key];
        toggle.classList.toggle("active", active);
        toggle.setAttribute("aria-pressed", String(active));
      });

    const windowTitle = get("window-title-input");
    if (windowTitle) windowTitle.value = c.windowTitle || "";

    const windowTitleFont = get("window-title-font-input");
    if (windowTitleFont) windowTitleFont.value = c.windowTitleFont || "";

    const windowTitleFontSize = get("window-title-font-size-input");
    if (windowTitleFontSize) windowTitleFontSize.value = c.windowTitleFontSize || 20;

    const syncToggle = (toggleId, visible, detailsId) => {
      const toggle = get(toggleId);
      if (!toggle) return;
      toggle.classList.toggle("active", visible);
      toggle.setAttribute("aria-pressed", String(visible));
      if (!detailsId) return;
      const details = get(detailsId);
      if (details) details.classList.toggle("collapsed", !visible);
      const section = toggle.closest(".config-section");
      if (section) section.classList.toggle("is-collapsed", !visible);
    };

    syncToggle("toggle-titlebar", !!c.showTitleBar, "titlebar-details");
    syncToggle(
      "toggle-titlebar-font",
      !!c.enableTitleBarFont,
      "titlebar-font-details",
    );
    ConfigApplier.syncTitleBarMaximizeCard(!!c.titleBarMaximized);
    syncToggle("toggle-footer-bar", c.showFooterBar !== false, null);
    syncToggle(
      "toggle-sidebar-glow",
      c.showSidebarGlow !== false,
      null,
    );
    syncToggle(
      "toggle-logo-icon",
      c.showLogoIcon !== false,
      "logo-icon-details",
    );
    syncToggle("toggle-nav-icons", c.showNavIcons !== false, "nav-icons-details");
    syncToggle(
      "toggle-bottom-icon",
      c.showBottomIcon !== false,
      "bottom-icon-details",
    );

    if (this.widgetsUI) {
      this.widgetsUI.syncFromConfig();
    }

    configLog.debug("配置项 UI 已同步");
  }

  formatColorValue(hexColor, format) {
    return ColorUtils.formatColorCode(hexColor, format) || "#000000";
  }

  getProfileNames(excludeName = "") {
    const selector = document.getElementById("profile-selector");
    if (!selector) return [];
    const excluded = String(excludeName || "").trim().toLowerCase();
    return Array.from(selector.options)
      .map((option) => (option.textContent || "").trim())
      .filter((name) => name && name.toLowerCase() !== excluded);
  }

  /**
   * 加载配置列表
   */
  async loadProfileList() {
    try {
      const profiles = await this.apiService.getProfiles();
      const selector = document.getElementById("profile-selector");

      if (!selector) return;

      // 清空现有选项
      selector.innerHTML = "";

      // 添加配置选项
      profiles.forEach((profile) => {
        const option = document.createElement("option");
        option.value = profile.id;
        option.textContent = profile.name;
        if (profile.isCurrent) {
          option.selected = true;
          this.currentProfileId = profile.id;
        }
        selector.appendChild(option);
      });

      // 更新按钮状态
      this.updateProfileButtonStates();
    } catch (error) {
      configLog.error("加载配置列表失败", error);
    }
  }

  /**
   * 更新配置按钮状态（默认配置不可删除/重命名）
   */
  updateProfileButtonStates() {
    const selector = document.getElementById("profile-selector");
    const renameBtn = document.getElementById("btn-rename-profile");
    const deleteBtn = document.getElementById("btn-delete-profile");
    const defaultProfileHint = document.getElementById("default-profile-hint");

    if (!selector) return;

    const selectedValue = selector.value;
    const isDefault = selectedValue === "default";

    if (renameBtn) {
      renameBtn.disabled = isDefault;
    }

    if (deleteBtn) {
      deleteBtn.disabled = isDefault;
    }

    if (defaultProfileHint) {
      defaultProfileHint.hidden = !isDefault;
    }
  }

  /**
   * 切换配置
   */
  async switchProfile(profileId) {
    const selector = document.getElementById("profile-selector");
    try {
      const saved = await this.flushPendingSave();
      if (!saved) {
        if (selector) selector.value = this.currentProfileId;
        this.updateProfileButtonStates();
        if (this.lastFlushReason !== "cancelled") {
          this.notificationManager.showSaveNotification(
            false,
            "当前配置保存失败，已取消切换",
            this.getUiAccentColor(),
          );
        }
        return;
      }

      await this.cancelPendingApply();
      const newConfig = await this.apiService.switchProfile(profileId);
      this.currentProfileId = profileId;
      this.loadProfileState(newConfig);
      this.lastSavedAt = new Date();
      this.renderProfileState();

      // 更新按钮状态
      this.updateProfileButtonStates();
      this.markApplyPending();

      // 显示Toast通知
      this.notificationManager.showProfileSwitchNotification(
        this.getUiAccentColor(),
      );
    } catch (error) {
      configLog.error("配置切换失败", error);
      if (this.hasUnappliedChanges() && !this.pendingApplyTimer) {
        this.lastEditAt = Date.now();
        this.startApplyTimer();
      }
      if (selector) selector.value = this.currentProfileId;
      this.updateProfileButtonStates();
      this.notificationManager.showSaveNotification(
        false,
        "配置切换失败: " + error.message,
        this.getUiAccentColor(),
      );
    }
  }

  /**
   * 新建配置
   */
  async createProfile(anchor = null) {
    const trigger = anchor || document.getElementById("btn-new-profile");
    const name = await DialogManager.showInputDialog({
      anchor: trigger,
      title: "新建配置",
      message: "请输入新配置的名称：",
      defaultValue: "新配置",
      placeholder: "配置名称",
      confirmText: "创建",
      showCancel: false,
      maxLength: 40,
      themeColor: this.getUiAccentColor(),
      validator: (value) => {
        const existing = this.getProfileNames().map((item) =>
          item.toLowerCase(),
        );
        if (existing.includes(value.toLowerCase())) {
          return "已存在同名配置";
        }
        return "";
      },
    });
    if (!name) {
      return;
    }

    try {
      const saved = await this.flushPendingSave();
      if (!saved) {
        if (this.lastFlushReason !== "cancelled") {
          this.notificationManager.showSaveNotification(
            false,
            "当前配置保存失败，已取消新建",
            this.getUiAccentColor(),
          );
        }
        return;
      }
      const profile = await this.apiService.createProfile(name);
      // 重新加载配置列表
      await this.loadProfileList();

      // 切换到新配置
      const selector = document.getElementById("profile-selector");
      if (selector) {
        selector.value = profile.id;
        await this.switchProfile(profile.id);
      }

      this.notificationManager.showSaveNotification(
        true,
        `配置 "${profile.name}" 创建成功`,
        this.getUiAccentColor(),
      );
    } catch (error) {
      configLog.error("配置创建失败", error);
      this.notificationManager.showSaveNotification(
        false,
        "配置创建失败: " + error.message,
        this.getUiAccentColor(),
      );
    }
  }

  /**
   * 重命名配置
   */
  async renameProfile(anchor = null) {
    const selector = document.getElementById("profile-selector");
    if (!selector) return;
    const trigger = anchor || document.getElementById("btn-rename-profile");

    const profileId = selector.value;
    if (profileId === "default") {
      this.notificationManager.showSaveNotification(
        false,
        "默认配置不能重命名",
        this.getUiAccentColor(),
      );
      return;
    }

    const currentName = selector.options[selector.selectedIndex].text;
    const newName = await DialogManager.showInputDialog({
      anchor: trigger,
      title: "重命名配置",
      message: `请输入 "${currentName}" 的新名称：`,
      defaultValue: currentName,
      placeholder: "配置名称",
      confirmText: "重命名",
      showCancel: false,
      maxLength: 40,
      themeColor: this.getUiAccentColor(),
      validator: (value) => {
        if (value === currentName.trim()) {
          return "新名称与原名称相同";
        }
        const existing = this.getProfileNames(currentName).map((item) =>
          item.toLowerCase(),
        );
        if (existing.includes(value.toLowerCase())) {
          return "已存在同名配置";
        }
        return "";
      },
    });

    if (!newName) {
      return;
    }

    try {
      await this.apiService.renameProfile(profileId, newName);
      // 重新加载配置列表
      await this.loadProfileList();

      // 保持选中当前配置
      selector.value = profileId;

      this.notificationManager.showSaveNotification(
        true,
        `配置已重命名为 "${newName}"`,
        this.getUiAccentColor(),
      );
    } catch (error) {
      configLog.error("配置重命名失败", error);
      this.notificationManager.showSaveNotification(
        false,
        "配置重命名失败: " + error.message,
        this.getUiAccentColor(),
      );
    }
  }

  /**
   * 复制配置
   */
  async duplicateProfile() {
    const selector = document.getElementById("profile-selector");
    if (!selector) return;

    const profileId = selector.value;

    try {
      const saved = await this.flushPendingSave();
      if (!saved) {
        if (this.lastFlushReason !== "cancelled") {
          this.notificationManager.showSaveNotification(
            false,
            "当前配置保存失败，已取消复制",
            this.getUiAccentColor(),
          );
        }
        return;
      }
      const profile = await this.apiService.duplicateProfile(profileId);
      // 重新加载配置列表
      await this.loadProfileList();

      // 切换到新配置
      selector.value = profile.id;
      await this.switchProfile(profile.id);

      this.notificationManager.showSaveNotification(
        true,
        `配置 "${profile.name}" 复制成功`,
        this.getUiAccentColor(),
      );
    } catch (error) {
      configLog.error("配置复制失败", error);
      this.notificationManager.showSaveNotification(
        false,
        "配置复制失败: " + error.message,
        this.getUiAccentColor(),
      );
    }
  }

  /**
   * 删除配置
   */
  async deleteProfile(anchor = null) {
    const selector = document.getElementById("profile-selector");
    if (!selector) return;
    const trigger = anchor || document.getElementById("btn-delete-profile");

    const profileId = selector.value;
    if (profileId === "default") {
      this.notificationManager.showSaveNotification(
        false,
        "默认配置不能删除",
        this.getUiAccentColor(),
      );
      return;
    }

    const profileName = selector.options[selector.selectedIndex].text;
    const confirmed = await DialogManager.showConfirmDialog({
      anchor: trigger,
      title: "删除配置",
      message: `确定要删除配置 "${profileName}" 吗？`,
      detail: "此操作无法撤销，请确认后继续。",
      confirmText: "删除",
      cancelText: "取消",
      danger: true,
      themeColor: this.getUiAccentColor(),
    });
    if (!confirmed) {
      return;
    }

    try {
      const saved = await this.flushPendingSave();
      if (!saved) {
        if (this.lastFlushReason !== "cancelled") {
          this.notificationManager.showSaveNotification(
            false,
            "当前配置保存失败，已取消删除",
            this.getUiAccentColor(),
          );
        }
        return;
      }
      await this.apiService.deleteProfile(profileId);
      // 重新加载配置列表（会自动切换到默认配置）
      await this.loadProfileList();

      // 切换到默认配置
      selector.value = "default";
      await this.switchProfile("default");

      this.notificationManager.showSaveNotification(
        true,
        `配置 "${profileName}" 已删除`,
        this.getUiAccentColor(),
      );
    } catch (error) {
      configLog.error("配置删除失败", error);
      this.notificationManager.showSaveNotification(
        false,
        "配置删除失败: " + error.message,
        this.getUiAccentColor(),
      );
    }
  }
}

const configManager = new ConfigManager();
