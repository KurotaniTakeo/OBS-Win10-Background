/**
 * 右侧预览与状态栏
 * - 管理可隐藏的右侧栏与放大预览浮层
 * - 将配置页当前草稿实时推送到场景页预览 iframe（预览模式）
 * - 展示 OBS 浏览器源地址与当前配置摘要
 */
class PreviewPanel {
  constructor(configManager) {
    this.configManager = configManager;
    this.storageKeys = {
      asideHidden: "obs.config.asideHidden",
      asideWidth: "obs.config.asideWidth",
      previewBg: "obs.config.previewBg",
    };
    this.asideMinWidth = 320;
    this.asideMaxWidth = 960;
    this.asideMinContentWidth = 360;
    this.asideDragState = null;
    this.currentAsideWidth = null;
    this.asideHasCustomWidth = false;
    this.validBackgrounds = ["checker", "black", "green", "light"];
    this.background = "checker";
    this.lastDraftJson = null;
    this.lastSummarySignature = "";
    this.syncedFrames = new Set();
    this.tickTimer = null;
    this.modalReturnFocus = null;
    this.previewSyncReady = false;
    this.performanceMode = false;
    this.previewPaused = false;
    this.asideHidden = false;
    this.asideFrame = null;
    this.largeFrame = null;
    this.livePanel = null;
    this.pausedPanel = null;
    this.pauseButton = null;
    this.enableButtons = [];
  }

  init() {
    this.layout = document.querySelector(".config-layout");
    this.aside = document.getElementById("config-aside");
    this.resizer = document.getElementById("aside-resizer");
    this.toggleButton = document.getElementById("btn-toggle-aside");
    this.toggleButtonText = document.getElementById("btn-toggle-aside-text");
    this.toggleButtonIcon = document.getElementById("btn-toggle-aside-icon");
    this.topbarCopyWrapper = document.getElementById("config-topbar-copy");
    this.topbarCopyButton = document.getElementById("btn-copy-url");
    this.copyMediaQuery = window.matchMedia("(max-width: 1200px)");

    this.previewCard = document.getElementById("preview-card");
    this.previewModal = document.getElementById("preview-modal");
    this.expandButton = document.getElementById("btn-expand-preview");
    this.closeModalButtons = Array.from(
      document.querySelectorAll(
        "#btn-close-preview-modal, [data-close-preview-modal]",
      ),
    );

    this.asideFrame = document.getElementById("preview-frame");
    this.largeFrame = document.getElementById("preview-frame-large");
    this.frames = [this.asideFrame, this.largeFrame].filter(Boolean);
    this.livePanel = document.getElementById("preview-live-panel");
    this.pausedPanel = document.getElementById("preview-paused-panel");
    this.pauseButton = document.getElementById("btn-pause-preview");
    this.enableButtons = [
      document.getElementById("btn-preview-enable"),
    ].filter(Boolean);
    this.stages = Array.from(document.querySelectorAll(".preview-stage"));
    this.bgButtons = Array.from(
      document.querySelectorAll(".preview-bg-btn"),
    );

    this.obsUrlElement = document.getElementById("obs-source-url");
    this.copyUrlButton = document.getElementById("btn-aside-copy-url");
    this.openSceneButton = document.getElementById("btn-aside-open-scene");

    this.initAsideResizer();
    this.initAsideToggle();
    this.initPerformancePause();
    this.initPreviewSync();
    this.initBackground();
    this.initModal();
    this.initUrlSection();
    this.initPageAwareness();

    if (this.configManager.config) {
      this.lastDraftJson = JSON.stringify(this.configManager.config);
    }
    this.refreshSummary();

    this.tickTimer = window.setInterval(() => this.tick(), 150);
  }

  /* ---------- 右侧栏显隐 ---------- */

  readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // ignore storage errors
    }
  }

  removeStorage(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      // ignore storage errors
    }
  }

  getAsideWidthBounds() {
    const viewportWidth =
      document.documentElement.clientWidth || window.innerWidth;
    const availableWidth = viewportWidth - 60 - this.asideMinContentWidth;
    return {
      min: this.asideMinWidth,
      max: Math.min(
        this.asideMaxWidth,
        Math.max(this.asideMinWidth, availableWidth),
      ),
    };
  }

  clampAsideWidth(width) {
    const bounds = this.getAsideWidthBounds();
    return Math.round(Math.min(bounds.max, Math.max(bounds.min, width)));
  }

  getDefaultAsideWidth() {
    const viewportWidth =
      document.documentElement.clientWidth || window.innerWidth;
    return Math.round(Math.min(560, Math.max(420, viewportWidth * 0.32)));
  }

  readStoredAsideWidth() {
    const raw = this.readStorage(this.storageKeys.asideWidth);
    if (raw === null || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  applyAsideWidth(width) {
    const clampedWidth = this.clampAsideWidth(width);
    document.documentElement.style.setProperty(
      "--aside-width",
      clampedWidth + "px",
    );
    this.currentAsideWidth = clampedWidth;
    this.asideHasCustomWidth = true;
    this.syncAsideResizerAria(clampedWidth);
    return clampedWidth;
  }

  syncAsideResizerAria(width) {
    if (!this.resizer) return;
    const bounds = this.getAsideWidthBounds();
    const value = Math.round(
      width || this.currentAsideWidth || this.getDefaultAsideWidth(),
    );
    this.resizer.setAttribute("aria-valuemin", String(bounds.min));
    this.resizer.setAttribute("aria-valuemax", String(bounds.max));
    this.resizer.setAttribute("aria-valuenow", String(value));
    this.resizer.setAttribute("aria-valuetext", value + " 像素");
  }

  initAsideResizer() {
    if (!this.layout || !this.aside || !this.resizer) return;

    const storedWidth = this.readStoredAsideWidth();
    if (storedWidth !== null) {
      this.applyAsideWidth(storedWidth);
    } else {
      this.currentAsideWidth = this.getDefaultAsideWidth();
      this.syncAsideResizerAria(this.currentAsideWidth);
    }

    this.resizer.addEventListener("pointerdown", (event) => {
      this.startAsideResize(event);
    });
    window.addEventListener("pointermove", (event) => {
      this.moveAsideResize(event);
    });
    window.addEventListener("pointerup", (event) => {
      this.finishAsideResize(event);
    });
    window.addEventListener("pointercancel", (event) => {
      this.finishAsideResize(event);
    });
    this.resizer.addEventListener("lostpointercapture", (event) => {
      this.finishAsideResize(event);
    });
    this.resizer.addEventListener("keydown", (event) => {
      this.handleAsideResizerKeydown(event);
    });
    this.resizer.addEventListener("dblclick", (event) => {
      event.preventDefault();
      this.resetAsideWidth();
    });
    window.addEventListener("resize", () => {
      if (this.asideHasCustomWidth) {
        const storedWidth = this.readStoredAsideWidth();
        this.applyAsideWidth(
          storedWidth !== null ? storedWidth : this.currentAsideWidth,
        );
      } else {
        this.currentAsideWidth = this.getDefaultAsideWidth();
        this.syncAsideResizerAria(this.currentAsideWidth);
      }
    });
  }

  startAsideResize(event) {
    if (
      event.button !== 0 ||
      !this.layout ||
      !this.aside ||
      this.layout.classList.contains("aside-hidden") ||
      this.asideDragState
    ) {
      return;
    }

    this.asideDragState = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      layoutRight: this.layout.getBoundingClientRect().right,
    };
    this.currentAsideWidth = this.clampAsideWidth(
      this.aside.getBoundingClientRect().width,
    );
    this.syncAsideResizerAria(this.currentAsideWidth);

    try {
      this.resizer.setPointerCapture(event.pointerId);
    } catch (error) {
      // ignore pointer capture errors
    }
    this.resizer.classList.add("is-dragging");
    this.layout.classList.add("aside-resizing");
    document.documentElement.classList.add("aside-resizing");
  }

  moveAsideResize(event) {
    const dragState = this.asideDragState;
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    this.applyAsideWidth(dragState.layoutRight - event.clientX);
  }

  finishAsideResize(event) {
    const dragState = this.asideDragState;
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    this.asideDragState = null;
    this.resizer.classList.remove("is-dragging");
    this.layout.classList.remove("aside-resizing");
    document.documentElement.classList.remove("aside-resizing");
    try {
      if (this.resizer.hasPointerCapture(dragState.pointerId)) {
        this.resizer.releasePointerCapture(dragState.pointerId);
      }
    } catch (error) {
      // ignore pointer capture errors
    }
    if (
      dragState.pointerType !== "keyboard" &&
      document.activeElement === this.resizer
    ) {
      this.resizer.blur();
    }
    if (this.currentAsideWidth !== null) {
      this.asideHasCustomWidth = true;
      this.writeStorage(
        this.storageKeys.asideWidth,
        String(this.currentAsideWidth),
      );
    }
  }

  handleAsideResizerKeydown(event) {
    if (
      !this.layout ||
      this.layout.classList.contains("aside-hidden") ||
      this.asideDragState
    ) {
      return;
    }

    const bounds = this.getAsideWidthBounds();
    const currentWidth =
      this.currentAsideWidth !== null
        ? this.currentAsideWidth
        : this.getDefaultAsideWidth();
    const step = event.shiftKey ? 48 : 16;
    let nextWidth = null;

    if (event.key === "ArrowLeft") {
      nextWidth = currentWidth + step;
    } else if (event.key === "ArrowRight") {
      nextWidth = currentWidth - step;
    } else if (event.key === "Home") {
      nextWidth = bounds.min;
    } else if (event.key === "End") {
      nextWidth = bounds.max;
    }

    if (nextWidth === null) return;
    event.preventDefault();
    const appliedWidth = this.applyAsideWidth(nextWidth);
    this.writeStorage(this.storageKeys.asideWidth, String(appliedWidth));
  }

  resetAsideWidth() {
    if (!this.layout || !this.aside) return;
    document.documentElement.style.removeProperty("--aside-width");
    this.removeStorage(this.storageKeys.asideWidth);
    this.asideHasCustomWidth = false;
    this.currentAsideWidth = this.getDefaultAsideWidth();
    this.syncAsideResizerAria(this.currentAsideWidth);
  }

  initAsideToggle() {
    if (!this.layout || !this.toggleButton) return;

    const hidden = this.readStorage(this.storageKeys.asideHidden) === "1";
    this.applyAsideVisibility(hidden);
    if (this.copyMediaQuery) {
      const syncCopyAccessibility = () => {
        this.applyTopbarCopyAccessibility(
          this.layout.classList.contains("aside-hidden"),
        );
      };
      if (typeof this.copyMediaQuery.addEventListener === "function") {
        this.copyMediaQuery.addEventListener("change", syncCopyAccessibility);
      } else if (typeof this.copyMediaQuery.addListener === "function") {
        this.copyMediaQuery.addListener(syncCopyAccessibility);
      }
    }

    this.toggleButton.addEventListener("click", () => {
      const currentlyHidden =
        this.layout.classList.contains("aside-hidden");
      const nextHidden = !currentlyHidden;
      this.applyAsideVisibility(nextHidden);
      this.writeStorage(
        this.storageKeys.asideHidden,
        nextHidden ? "1" : "0",
      );
      if (!nextHidden) {
        this.ensureFramesSynced();
      }
    });
  }

  applyAsideVisibility(hidden) {
    if (!this.layout) return;
    this.asideHidden = !!hidden;
    document.documentElement.classList.remove("aside-init-hidden");
    document.documentElement.classList.toggle("aside-hidden", hidden);
    this.layout.classList.toggle("aside-hidden", hidden);

    if (this.aside) {
      this.aside.setAttribute("aria-hidden", String(hidden));
      if (hidden) {
        this.aside.setAttribute("inert", "");
      } else {
        this.aside.removeAttribute("inert");
      }
    }

    if (this.resizer) {
      this.resizer.tabIndex = hidden ? -1 : 0;
      if (hidden) {
        this.resizer.setAttribute("aria-hidden", "true");
      } else {
        this.resizer.removeAttribute("aria-hidden");
      }
    }

    const label = hidden ? "显示右侧栏" : "隐藏右侧栏";
    this.toggleButton.setAttribute("aria-pressed", String(!hidden));
    this.toggleButton.setAttribute("aria-label", label);
    if (this.toggleButtonText) {
      this.toggleButtonText.textContent = label;
    }
    if (this.toggleButtonIcon) {
      this.toggleButtonIcon.textContent = hidden ? "\uEA5B" : "\uE890";
    }
    this.applyTopbarCopyAccessibility(hidden);
    this.syncPreviewState();
  }

  applyTopbarCopyAccessibility(hidden) {
    if (!this.topbarCopyWrapper || !this.topbarCopyButton) return;
    const narrow = this.copyMediaQuery ? this.copyMediaQuery.matches : false;
    const available = hidden || narrow;
    this.topbarCopyWrapper.setAttribute("aria-hidden", String(!available));
    this.topbarCopyButton.tabIndex = available ? 0 : -1;
  }

  /* ---------- 精简模式与预览按需挂载 ---------- */

  initPerformancePause() {
    const preferencesManager = this.configManager.preferencesManager;
    this.performanceMode = !!(
      preferencesManager && preferencesManager.get("performanceMode") === true
    );
    this.previewPaused = this.performanceMode;

    if (this.pauseButton) {
      this.pauseButton.addEventListener("click", () => {
        this.setPreviewPaused(true);
      });
    }
    this.enableButtons.forEach((button) => {
      button.addEventListener("click", () => {
        this.setPreviewPaused(false);
      });
    });
    window.addEventListener("config:preferenceschange", () => {
      const next = !!(
        preferencesManager && preferencesManager.get("performanceMode") === true
      );
      if (next === this.performanceMode) return;
      this.performanceMode = next;
      this.previewPaused = next;
      this.syncPreviewState();
    });
  }

  setPreviewPaused(paused) {
    this.previewPaused = !!paused;
    this.syncPreviewState();
  }

  isAsidePreviewNarrow() {
    return this.copyMediaQuery ? this.copyMediaQuery.matches : false;
  }

  isAboutPageActive() {
    const activePage = document.querySelector(".config-page.active");
    return !!activePage && activePage.id === "page-about";
  }

  setPreviewPanelCollapsed(panel, collapsed) {
    if (!panel) return;
    panel.classList.toggle("collapsed", collapsed);
    panel.setAttribute("aria-hidden", String(collapsed));
    if ("inert" in panel) panel.inert = collapsed;
  }

  syncPreviewState() {
    if (!this.previewSyncReady) return;
    this.setPreviewPanelCollapsed(this.livePanel, this.previewPaused);
    this.setPreviewPanelCollapsed(this.pausedPanel, !this.previewPaused);
    if (this.expandButton) {
      this.expandButton.hidden = this.previewPaused;
    }
    if (this.pauseButton) {
      this.pauseButton.hidden = this.previewPaused;
    }
    if (
      this.previewPaused &&
      this.previewModal &&
      !this.previewModal.hidden
    ) {
      this.previewModal.hidden = true;
      this.previewModal.setAttribute("aria-hidden", "true");
      this.modalReturnFocus = null;
    }

    const isAboutPage = this.isAboutPageActive();
    const modalOpen = !!this.previewModal && !this.previewModal.hidden;
    const asideVisible =
      !this.asideHidden &&
      !isAboutPage &&
      !modalOpen &&
      !this.isAsidePreviewNarrow();
    const largeVisible = modalOpen && !isAboutPage;

    this.updateFrameMount(
      this.asideFrame,
      asideVisible && !this.previewPaused,
    );
    this.updateFrameMount(
      this.largeFrame,
      largeVisible && !this.previewPaused,
    );
    this.syncDemoButtons();
  }

  isFrameMounted(frame) {
    return !!frame && frame.dataset.previewMounted === "1";
  }

  mountFrame(frame) {
    if (!frame || this.isFrameMounted(frame)) return;
    const src = frame.dataset.previewSrc || "/?preview=1";
    this.syncedFrames.delete(frame);
    frame.dataset.previewMounted = "1";
    frame.src = src;
  }

  unmountFrame(frame) {
    if (!frame || !this.isFrameMounted(frame)) return;
    this.syncedFrames.delete(frame);
    frame.dataset.previewMounted = "0";
    frame.src = "about:blank";
  }

  updateFrameMount(frame, shouldMount) {
    if (!frame) return;
    if (shouldMount) {
      this.mountFrame(frame);
    } else {
      this.unmountFrame(frame);
    }
  }

  /* ---------- 预览草稿同步 ---------- */

  getDemoFrame() {
    return this.frames.find(
      (frame) => this.isFrameMounted(frame) && this.syncedFrames.has(frame),
    );
  }

  syncDemoButtons() {
    const ready = !!this.getDemoFrame();
    for (const button of this.demoButtons) {
      button.disabled = !ready;
      const hint = document.getElementById(button.getAttribute("aria-describedby"));
      hint.hidden = ready;
      if (!ready) {
        hint.textContent = this.isAsidePreviewNarrow()
          ? "请加宽窗口以显示实时预览。"
          : this.asideHidden
            ? "展开右侧栏后可使用演示。"
            : this.previewPaused
              ? "启用实时预览后可使用演示。"
              : "正在加载实时预览…";
      }
    }
  }

  initPreviewSync() {
    this.demoButtons = document.querySelectorAll("[data-preview-demo]");
    for (const button of this.demoButtons) {
      button.addEventListener("click", () => {
        const frame = this.getDemoFrame();
        if (!frame) return;
        this.tick();
        this.postToFrame(frame, { type: button.dataset.previewDemo });
      });
    }
    window.addEventListener("message", (event) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "obs-preview-ready") {
        this.ensureFramesSynced();
        return;
      }

      if (data.type === "obs-preview-synced") {
        const sourceFrame = this.frames.find(
          (frame) => frame.contentWindow === event.source,
        );
        if (sourceFrame && this.isFrameMounted(sourceFrame)) {
          this.syncedFrames.add(sourceFrame);
          this.syncDemoButtons();
        }
      }
    });

    this.frames.forEach((frame) => {
      frame.dataset.previewMounted = "0";
      frame.addEventListener("load", () => {
        if (!this.isFrameMounted(frame)) return;
        this.syncedFrames.delete(frame);
        this.syncDemoButtons();
        this.syncFrame(frame);
      });
    });

    if (this.copyMediaQuery) {
      const syncNarrowPreview = () => this.syncPreviewState();
      if (typeof this.copyMediaQuery.addEventListener === "function") {
        this.copyMediaQuery.addEventListener("change", syncNarrowPreview);
      } else if (typeof this.copyMediaQuery.addListener === "function") {
        this.copyMediaQuery.addListener(syncNarrowPreview);
      }
    }

    this.previewSyncReady = true;
    this.syncPreviewState();
  }

  postToFrame(frame, message) {
    if (!frame || !this.isFrameMounted(frame) || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage(message, window.location.origin);
    } catch (error) {
      // ignore postMessage errors
    }
  }

  pushBackdropToFrame(frame) {
    this.postToFrame(frame, {
      type: "obs-preview-backdrop",
      background: this.background,
    });
  }

  syncFrame(frame) {
    if (!this.isFrameMounted(frame)) return;
    this.pushBackdropToFrame(frame);
    this.postToFrame(frame, {
      type: "obs-preview-config",
      config: this.configManager.config,
      profileId: this.configManager.currentProfileId || "",
    });
  }

  pushDraft() {
    this.frames.forEach((frame) => {
      if (this.isFrameMounted(frame)) this.syncFrame(frame);
    });
  }

  /**
   * 预览 iframe 完成挂载前可能错过早期的 postMessage，
   * 未收到 synced 回执的帧会在每次 tick 时重发，收到回执后停止。
   */
  ensureFramesSynced() {
    this.frames.forEach((frame) => {
      if (!this.isFrameMounted(frame) || this.syncedFrames.has(frame)) return;
      this.syncFrame(frame);
    });
  }

  tick() {
    if (!this.configManager.config) return;

    const json = JSON.stringify(this.configManager.config);
    if (json !== this.lastDraftJson) {
      this.lastDraftJson = json;
      this.pushDraft();
    }

    this.ensureFramesSynced();
    this.refreshSummary();
  }

  /* ---------- 预览背景 ---------- */

  initBackground() {
    const saved = this.readStorage(this.storageKeys.previewBg);
    if (this.validBackgrounds.includes(saved)) {
      this.background = saved;
    }

    this.bgButtons.forEach((button) => {
      button.addEventListener("click", () => {
        this.setBackground(button.dataset.previewBg, true);
      });
    });

    this.applyBackground();
  }

  setBackground(background, persist) {
    if (!this.validBackgrounds.includes(background)) return;
    this.background = background;
    this.applyBackground();
    if (persist) {
      this.writeStorage(this.storageKeys.previewBg, background);
    }
  }

  applyBackground() {
    this.stages.forEach((stage) => {
      stage.dataset.bg = this.background;
    });
    this.bgButtons.forEach((button) => {
      const active = button.dataset.previewBg === this.background;
      button.classList.toggle("active", active);
      button.classList.toggle("w10-button--accent", active);
      button.classList.toggle("w10-button--standard", !active);
      button.setAttribute("aria-pressed", String(active));
    });
    this.frames.forEach((frame) => {
      if (this.isFrameMounted(frame)) this.pushBackdropToFrame(frame);
    });
  }

  /* ---------- 放大预览浮层 ---------- */

  initModal() {
    if (!this.previewModal) return;

    if (this.expandButton) {
      this.expandButton.addEventListener("click", () => this.openModal());
    }

    this.closeModalButtons.forEach((button) => {
      button.addEventListener("click", () => this.closeModal());
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !this.previewModal.hidden) {
        this.closeModal();
      }
    });
  }

  openModal() {
    if (!this.previewModal || this.previewPaused) return;
    this.modalReturnFocus = document.activeElement;
    this.previewModal.hidden = false;
    this.previewModal.setAttribute("aria-hidden", "false");
    this.applyBackground();
    this.syncPreviewState();
    this.ensureFramesSynced();

    const closeButton = document.getElementById("btn-close-preview-modal");
    if (closeButton) {
      closeButton.focus();
    }
  }

  closeModal() {
    if (!this.previewModal || this.previewModal.hidden) return;
    this.previewModal.hidden = true;
    this.previewModal.setAttribute("aria-hidden", "true");
    this.syncPreviewState();
    if (
      this.modalReturnFocus &&
      typeof this.modalReturnFocus.focus === "function"
    ) {
      this.modalReturnFocus.focus();
    }
    this.modalReturnFocus = null;
  }

  /* ---------- OBS 浏览器源地址 ---------- */

  initUrlSection() {
    const url = new URL(window.location.href);
    const port = url.port || (url.protocol === "https:" ? "443" : "80");
    this.obsUrl = `http://localhost:${port}`;

    if (this.obsUrlElement) {
      this.obsUrlElement.value = this.obsUrl;
      this.obsUrlElement.addEventListener("focus", () => {
        this.obsUrlElement.select();
      });
      this.obsUrlElement.addEventListener("click", () => {
        this.obsUrlElement.select();
      });
    }

    if (this.copyUrlButton) {
      this.copyUrlButton.addEventListener("click", () => {
        const sourceButton = document.getElementById("btn-copy-url");
        if (sourceButton) {
          sourceButton.click();
        }
      });
    }

    if (this.openSceneButton) {
      this.openSceneButton.addEventListener("click", () => {
        window.open(`${this.obsUrl}/`, "_blank", "noopener");
      });
    }
  }

  /* ---------- 页面切换（关于页隐藏预览） ---------- */

  initPageAwareness() {
    this.handlePageChange = () => this.updatePageAwareness();
    window.addEventListener("config:pagechange", this.handlePageChange);
    this.updatePageAwareness();
  }

  updatePageAwareness() {
    const isAboutPage = this.isAboutPageActive();

    if (this.previewCard) {
      this.previewCard.hidden = isAboutPage;
    }
    if (isAboutPage) {
      this.closeModal();
    }
    this.syncPreviewState();
  }

  /* ---------- 当前配置摘要 ---------- */

  normalizeHexColor(color, fallback) {
    if (!color) return fallback;
    try {
      if (typeof ColorUtils !== "undefined" && ColorUtils.rgbToHex) {
        const hex = ColorUtils.rgbToHex(String(color));
        if (hex) return hex.toUpperCase();
      }
    } catch (error) {
      // ignore invalid color
    }
    return String(color).toUpperCase();
  }

  getProfileName() {
    const selector = document.getElementById("profile-selector");
    if (selector && selector.options && selector.selectedIndex >= 0) {
      const option = selector.options[selector.selectedIndex];
      if (option && option.textContent) {
        return option.textContent.trim();
      }
    }
    return "默认配置";
  }

  formatSaveState() {
    const status = this.configManager.saveStatus || "saved";
    const lastSavedAt = this.configManager.lastSavedAt;

    if (status === "pending") {
      if (!this.configManager.isAutoSaveEnabled()) {
        return { text: "未保存（自动保存已关闭）", className: "is-pending" };
      }
      return { text: "等待自动保存…", className: "is-pending" };
    }
    if (status === "saving") {
      return { text: "正在保存…", className: "is-saving" };
    }
    if (status === "error") {
      return { text: "保存失败", className: "is-error" };
    }
    if (lastSavedAt instanceof Date && !isNaN(lastSavedAt.getTime())) {
      const pad = (value) => String(value).padStart(2, "0");
      const time = `${pad(lastSavedAt.getHours())}:${pad(
        lastSavedAt.getMinutes(),
      )}:${pad(lastSavedAt.getSeconds())}`;
      return { text: `已保存 ${time}`, className: "" };
    }
    return { text: "已同步", className: "" };
  }

  formatApplyState() {
    const status = this.configManager.applyStatus || "applied";
    const lastAppliedAt = this.configManager.lastAppliedAt;

    if (status === "pending") {
      return { text: "等待应用到 OBS…", className: "is-pending" };
    }
    if (status === "applying") {
      return { text: "正在应用到 OBS…", className: "is-saving" };
    }
    if (status === "error") {
      return { text: "应用失败", className: "is-error" };
    }
    if (lastAppliedAt instanceof Date && !isNaN(lastAppliedAt.getTime())) {
      const pad = (value) => String(value).padStart(2, "0");
      const time = `${pad(lastAppliedAt.getHours())}:${pad(
        lastAppliedAt.getMinutes(),
      )}:${pad(lastAppliedAt.getSeconds())}`;
      return { text: `已应用 ${time}`, className: "" };
    }
    return { text: "已同步", className: "" };
  }

  summarizeFont(fontFamily) {
    const parts = String(fontFamily || "")
      .split(",")
      .map((part) => part.trim().replace(/^['"]|['"]$/g, ""))
      .filter(Boolean);
    if (parts.length === 0) {
      return { short: "默认字体", full: "默认字体" };
    }
    const extra = parts.length > 1 ? ` (+${parts.length - 1})` : "";
    return { short: `${parts[0]}${extra}`, full: parts.join(" → ") };
  }

  refreshSummary() {
    const config = this.configManager.config;
    if (!config) return;

    const saveSig = `${this.configManager.saveStatus || ""}|${
      this.configManager.isAutoSaveEnabled() ? "auto" : "manual"
    }|${
      this.configManager.lastSavedAt instanceof Date
        ? this.configManager.lastSavedAt.getTime()
        : ""
    }|${this.configManager.applyStatus || ""}|${
      this.configManager.lastAppliedAt instanceof Date
        ? this.configManager.lastAppliedAt.getTime()
        : ""
    }`;
    const signature = `${saveSig}|${this.getProfileName()}|${
      this.configManager.platform || ""
    }|${this.lastDraftJson || ""}`;
    if (signature === this.lastSummarySignature) return;
    this.lastSummarySignature = signature;

    this.renderSummary(config);
  }

  renderSummary(config) {
    const get = (id) => document.getElementById(id);

    const profileEl = get("summary-profile");
    if (profileEl) profileEl.textContent = this.getProfileName();

    const saveEl = get("summary-save-state");
    if (saveEl) {
      const state = this.formatSaveState();
      saveEl.textContent = state.text;
      saveEl.className = state.className;
    }

    const applyEl = get("summary-apply-state");
    if (applyEl) {
      const state = this.formatApplyState();
      applyEl.textContent = state.text;
      applyEl.className = state.className;
    }

    const themeHex = this.normalizeHexColor(config.themeColor, "#006ECA");
    const themeSwatch = get("summary-theme-swatch");
    if (themeSwatch) themeSwatch.style.backgroundColor = themeHex;
    const themeText = get("summary-theme-color");
    if (themeText) themeText.textContent = themeHex;

    const fontInfo = this.summarizeFont(config.fontFamily);
    const fontEl = get("summary-font");
    if (fontEl) {
      fontEl.textContent = fontInfo.short;
      fontEl.title = fontInfo.full;
    }

    const navCount = String(config.navIconsBlack || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean).length;
    const iconsEl = get("summary-icons");
    if (iconsEl) {
      const navLabel =
        config.showNavIcons === false ? "导航隐藏" : `导航 ${navCount}`;
      const logoLabel =
        config.showLogoIcon === false ? "Logo 关" : "Logo 开";
      const bottomLabel =
        config.showBottomIcon === false ? "底部 关" : "底部 开";
      iconsEl.textContent = `${navLabel} · ${logoLabel} · ${bottomLabel}`;
    }

    const titlebarEl = get("summary-titlebar");
    if (titlebarEl) {
      if (config.showTitleBar === false) {
        titlebarEl.textContent = "已隐藏";
      } else {
        const visibility = ConfigApplier.resolveTitleBarButtonVisibility(
          config,
        );
        const buttonCount = Object.values(visibility).filter(Boolean).length;
        titlebarEl.textContent = `显示 · ${buttonCount} 个按钮`;
      }
    }

    const widgets =
      typeof WidgetUtils !== "undefined"
        ? WidgetUtils.normalizeWidgets(config.widgets)
        : null;
    const todoEl = get("summary-todo");
    if (todoEl) {
      if (!widgets || !widgets.todo.enabled) {
        todoEl.textContent = "未启用";
      } else {
        todoEl.textContent = `已启用 · ${widgets.todo.items.length} 条`;
      }
    }
    const nowPlayingEl = get("summary-now-playing");
    if (nowPlayingEl) {
      if (!widgets || !widgets.nowPlaying.enabled) {
        nowPlayingEl.textContent = "未启用";
      } else {
        const modeLabels = {
          popup: "弹出后收起",
          flyout: "仅弹窗",
          always: "常驻展开",
          strip: "仅迷你条",
        };
        const modeLabel =
          modeLabels[widgets.nowPlaying.mode] || modeLabels.popup;
        nowPlayingEl.textContent = `已启用 · ${modeLabel}`;
      }
    }
    const danmakuEl = get("summary-danmaku");
    if (danmakuEl) {
      if (!widgets || !widgets.danmaku.enabled) {
        danmakuEl.textContent = "未启用";
      } else {
        const room = widgets.danmaku.roomId || "未填房间号";
        danmakuEl.textContent = `已启用 · 房间 ${room}`;
      }
    }
    const platform = this.configManager.platform || "";
    const oopzSupported =
      typeof WidgetUtils !== "undefined" &&
      typeof WidgetUtils.isOopzSupportedPlatform === "function"
        ? WidgetUtils.isOopzSupportedPlatform(platform)
        : platform === "win32";
    const oopzEl = get("summary-oopz");
    if (oopzEl) {
      if (!oopzSupported) {
        oopzEl.textContent = "当前平台不可用（仅支持 Windows）";
      } else if (!widgets || !widgets.oopz.enabled) {
        oopzEl.textContent = widgets && widgets.oopz.selfName
          ? "未启用 · 已设昵称"
          : "未启用";
      } else {
        const modeLabel =
          widgets.oopz.inactiveMode === "hide"
            ? "仅显示说话中"
            : widgets.oopz.idleHide
              ? `未说话淡出 · ${widgets.oopz.idleTimeout}s`
              : "保留未说话成员";
        oopzEl.textContent = `已启用 · ${modeLabel}`;
      }
    }
    const statusCardsEl = get("summary-status-cards");
    if (statusCardsEl) {
      if (!widgets) {
        statusCardsEl.textContent = "未显示";
      } else {
        const shownCount = widgets.statusCards.cards.filter(
          (card) => card.enabled,
        ).length;
        const linkLabel =
          oopzSupported && widgets.statusCards.oopzMuteLink
            ? "含语音联动"
            : "";
        if (shownCount && linkLabel) {
          statusCardsEl.textContent = `显示中 · ${shownCount} 张 · ${linkLabel}`;
        } else if (shownCount) {
          statusCardsEl.textContent = `显示中 · ${shownCount} 张`;
        } else if (linkLabel) {
          statusCardsEl.textContent = `待命 · ${linkLabel}`;
        } else {
          statusCardsEl.textContent = "未显示";
        }
      }
    }
  }
}
