/**
 * 通知系统 - 处理所有提示和通知（toast 风格，支持右下角 / 右上角弹出）
 * 使用 DialogManager.ensureModalStyles() 中的统一 .app-toast 样式
 */
class NotificationManager {
  static POSITIONS = new Set(["bottom-right", "top-right"]);
  static EDGE_OFFSET = 20;
  static GAP = 10;

  constructor() {
    this.notificationContainer = [];
    this.position = "bottom-right";
  }

  setPosition(position) {
    this.position = NotificationManager.POSITIONS.has(position)
      ? position
      : "bottom-right";
    this.updateNotificationPositions();
  }

  _escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  _createToast({ accentColor, icon, title, message, hint, urlDisplay, duration }) {
    DialogManager.ensureModalStyles();

    const safeAccent = /^[#(),.%\sa-zA-Z0-9-]+$/.test(String(accentColor || ""))
      ? String(accentColor)
      : "#006eca";
    const toast = document.createElement("div");
    toast.className = "app-toast";
    toast.style.setProperty("--toast-accent", safeAccent);

    const bodyHtml = [
      '<div style="display: flex; padding: 16px 16px 12px 16px; align-items: flex-start; position: relative;">',
      `<div class="app-toast-icon" style="background: ${this._escapeHtml(safeAccent)};">${this._escapeHtml(icon)}</div>`,
      '<div style="flex: 1; min-width: 0;">',
      title ? `<div class="app-toast-title">${this._escapeHtml(title)}</div>` : "",
      message ? `<div class="app-toast-message">${this._escapeHtml(message)}</div>` : "",
      hint ? `<div class="app-toast-hint">${this._escapeHtml(hint)}</div>` : "",
      urlDisplay ? `<div class="app-toast-url">${this._escapeHtml(urlDisplay)}</div>` : "",
      "</div>",
      '<button class="app-toast-close">✕</button>',
      "</div>",
      '<div class="app-toast-progress"></div>',
    ].join("");

    toast.innerHTML = bodyHtml;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add("show");
    });

    const progressBar = toast.querySelector(".app-toast-progress");
    const closeBtn = toast.querySelector(".app-toast-close");

    const notificationObj = {
      element: toast,
      progressBar: progressBar,
      startTime: Date.now(),
      duration: duration,
      elapsedBeforePause: 0,
      isPaused: false,
      timer: null,
    };

    this.notificationContainer.push(notificationObj);
    this.updateNotificationPositions();

    const startCountdown = () => {
      if (notificationObj.isPaused) return;
      const elapsed = Date.now() - notificationObj.startTime;
      const progress = Math.min(elapsed / duration, 1);
      progressBar.style.transform = `scaleX(${1 - progress})`;
      if (progress >= 1) {
        this.removeNotification(notificationObj);
      } else {
        notificationObj.timer = requestAnimationFrame(startCountdown);
      }
    };

    toast.addEventListener("mouseenter", () => {
      if (notificationObj.isPaused) return;
      notificationObj.isPaused = true;
      notificationObj.elapsedBeforePause = Date.now() - notificationObj.startTime;
      if (notificationObj.timer) {
        cancelAnimationFrame(notificationObj.timer);
        notificationObj.timer = null;
      }
      progressBar.style.transition = "none";
    });

    toast.addEventListener("mouseleave", () => {
      if (!notificationObj.isPaused) return;
      notificationObj.isPaused = false;
      notificationObj.startTime = Date.now() - notificationObj.elapsedBeforePause;
      startCountdown();
    });

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.removeNotification(notificationObj);
    });

    startCountdown();
    return notificationObj;
  }

  showSaveNotification(
    success = true,
    message = "配置已保存",
    themeColor = "#006eca",
  ) {
    this._createToast({
      accentColor: success ? themeColor : "#e81123",
      icon: success ? "✓" : "✕",
      title: success ? "OBS Windows 10 Background" : "操作失败",
      message: message,
      hint: success ? "刷新页面查看新配置" : "请运行: npm start",
      duration: 3000,
    });
  }

  showToastPositionNotification(position, themeColor = "#006eca") {
    const label = position === "top-right" ? "右上角" : "右下角";
    this._createToast({
      accentColor: themeColor,
      icon: "✓",
      title: "Toast 通知位置已更新",
      message: `之后的 Toast 通知会显示在${label}。`,
      duration: 3000,
    });
  }

  showCopyUrlNotification(url, themeColor = "#006eca") {
    this._createToast({
      accentColor: themeColor,
      icon: "✓",
      title: "OBS Windows 10 Background",
      message: "已复制，请前往OBS中使用",
      urlDisplay: url,
      duration: 3000,
    });
  }

  showUpdateStatusNotification({
    title,
    message,
    themeColor = "#006eca",
    isError = false,
  }) {
    this._createToast({
      accentColor: isError ? "#e81123" : themeColor,
      icon: isError ? "✕" : "✓",
      title: title,
      message: message,
      duration: 3500,
    });
  }


  /**
   * 显示 Now Playing 就绪 / 依赖提示（macOS 为 nowplaying-cli，Windows 为 SMTC）
   * @param {"missing"|"error"|"ready"} state - 依赖状态
   * @param {string} themeColor - 主题颜色
   * @param {string} platform - 运行平台（process.platform）
   */
  showNowPlayingDependencyNotification(state, themeColor = "#006eca", platform = "") {
    const presets = {
      missing: {
        accentColor: "#d83b01",
        icon: "!",
        title: "需要安装 nowplaying-cli",
        message:
          "macOS 需要通过 nowplaying-cli 2.0 或更高版本读取系统正在播放信息。",
        hint: "在终端执行 brew install nowplaying-cli；安装后会自动检测并恢复。",
        duration: 8000,
      },
      error: {
        accentColor: "#d83b01",
        icon: "!",
        title: "nowplaying-cli 运行异常",
        message:
          "请确认 nowplaying-cli 版本不低于 2.0；旧版本或 macOS 更新可能导致读取失败。",
        hint: "可执行 brew upgrade nowplaying-cli，然后在“正在播放”设置中重新检测。",
        duration: 8000,
      },
      ready: {
        accentColor: themeColor,
        icon: "✓",
        title:
          platform === "win32"
            ? "正在播放已就绪"
            : "已检测到 nowplaying-cli",
        message:
          platform === "win32"
            ? "已连接 Windows 系统媒体控件（SMTC），播放音乐时会自动显示。"
            : "正在播放小组件已就绪，播放音乐时会自动显示。",
        duration: 4500,
      },
    };
    const preset = presets[state] || presets.missing;
    this._createToast(preset);
  }

  updateNotificationPositions() {
    if (!this.notificationContainer) return;
    const isTop = this.position === "top-right";
    let offset = NotificationManager.EDGE_OFFSET;
    this.notificationContainer.forEach((notif) => {
      if (isTop) {
        notif.element.style.top = `${offset}px`;
        notif.element.style.bottom = "auto";
      } else {
        notif.element.style.top = "auto";
        notif.element.style.bottom = `${offset}px`;
      }
      offset += notif.element.offsetHeight + NotificationManager.GAP;
    });
  }

  removeNotification(notificationObj) {
    if (!notificationObj || !notificationObj.element) return;
    if (notificationObj.timer) {
      cancelAnimationFrame(notificationObj.timer);
    }

    notificationObj.element.classList.remove("show");
    notificationObj.element.style.right = "-400px";

    setTimeout(() => {
      if (notificationObj.element.parentNode) {
        document.body.removeChild(notificationObj.element);
      }
      if (this.notificationContainer) {
        const index = this.notificationContainer.indexOf(notificationObj);
        if (index > -1) {
          this.notificationContainer.splice(index, 1);
        }
        this.updateNotificationPositions();
      }
    }, 300);
  }

  /**
   * 显示配置切换成功通知（统一走 _createToast，样式由 w10/bridge.css 提供）
   * @param {string} themeColor - 主题颜色
   */
  showProfileSwitchNotification(themeColor = "#006eca") {
    this._createToast({
      accentColor: themeColor,
      icon: "✓",
      title: "配置切换成功",
      message: "配置已切换，外观已更新",
      duration: 3000,
    });
  }
}
