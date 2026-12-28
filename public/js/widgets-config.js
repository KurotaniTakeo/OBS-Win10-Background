/**
 * 配置页：小组件（Todolist / Now Playing）
 */
const RUNTIME_HEIGHT_FALLBACK_MS = 400;
const OVERLAP_NOTICE_HIDE_FALLBACK_MS = 350;
const WIDGET_GLOBAL_CONTROLS = [
  { id: "todo", key: "todo", label: "待办清单" },
  { id: "nowPlaying", key: "now-playing", label: "正在播放" },
  { id: "danmaku", key: "danmaku", label: "直播弹幕" },
  { id: "oopz", key: "oopz", label: "语音面板" },
  { id: "statusCards", key: "status-cards", label: "状态卡片" },
];
const OVERLAP_WIDGET_ROUTE_KEYS = {
  todo: "widget-todo",
  nowPlaying: "widget-now-playing",
  danmaku: "widget-danmaku",
  statusCards: "widget-status-cards",
  oopz: "widget-voice",
};

function prefersReducedMotionForHeight() {
  try {
    return !!(
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch (error) {
    return false;
  }
}

function clearRuntimeHeightTransition(runtime) {
  if (!runtime) return;
  if (runtime._runtimeHeightEndHandler) {
    runtime.removeEventListener(
      "transitionend",
      runtime._runtimeHeightEndHandler,
    );
    runtime._runtimeHeightEndHandler = null;
  }
  if (runtime._runtimeHeightTimer) {
    clearTimeout(runtime._runtimeHeightTimer);
    runtime._runtimeHeightTimer = null;
  }
  runtime.classList.remove("is-height-animating");
  runtime.style.height = "";
}

function animateRuntimeHeight(runtime, startHeight) {
  if (!runtime) return;
  const start = Math.max(0, Number(startHeight) || 0);
  clearRuntimeHeightTransition(runtime);
  const end = runtime.hidden ? 0 : runtime.getBoundingClientRect().height;
  if (prefersReducedMotionForHeight() || Math.abs(end - start) < 0.5) {
    return;
  }
  runtime.style.height = start.toFixed(2) + "px";
  void runtime.offsetHeight;
  runtime.classList.add("is-height-animating");
  runtime.style.height = end.toFixed(2) + "px";
  const finish = () => {
    if (runtime._runtimeHeightEndHandler) {
      runtime.removeEventListener(
        "transitionend",
        runtime._runtimeHeightEndHandler,
      );
      runtime._runtimeHeightEndHandler = null;
    }
    if (runtime._runtimeHeightTimer) {
      clearTimeout(runtime._runtimeHeightTimer);
      runtime._runtimeHeightTimer = null;
    }
    runtime.classList.remove("is-height-animating");
    runtime.style.height = "";
  };
  const onEnd = (event) => {
    if (event.target !== runtime || event.propertyName !== "height") return;
    finish();
  };
  runtime._runtimeHeightEndHandler = onEnd;
  runtime.addEventListener("transitionend", onEnd);
  runtime._runtimeHeightTimer = setTimeout(finish, RUNTIME_HEIGHT_FALLBACK_MS);
}

function clearOverlapNoticeHide(notice) {
  if (!notice) return;
  if (notice._overlapHideHandler) {
    notice.removeEventListener("transitionend", notice._overlapHideHandler);
    notice._overlapHideHandler = null;
  }
  if (notice._overlapHideTimer) {
    clearTimeout(notice._overlapHideTimer);
    notice._overlapHideTimer = null;
  }
}

function finishOverlapNoticeHide(notice) {
  if (!notice) return;
  clearOverlapNoticeHide(notice);
  if (!notice.classList.contains("collapsed")) return;
  notice.hidden = true;
  const textEl = notice.querySelector(".widget-overlap-notice-text");
  if (textEl) textEl.replaceChildren();
  notice._overlapSignature = "";
}

function buildOverlapNoticeFragment(parts) {
  const fragment = document.createDocumentFragment();
  parts.forEach((part) => {
    if (part.type === "link") {
      const link = document.createElement("a");
      link.className = "widget-overlap-notice-link";
      link.href = part.href;
      link.dataset.overlapRoute = part.routeKey;
      link.title = `前往「${part.label}」设置`;
      link.setAttribute("aria-label", `前往「${part.label}」设置`);
      link.textContent = part.label;
      fragment.appendChild(link);
      return;
    }
    fragment.appendChild(document.createTextNode(part.text));
  });
  return fragment;
}

function updateOverlapNotice(notice, parts) {
  if (!notice) return;
  const textEl = notice.querySelector(".widget-overlap-notice-text");
  const hasContent = Array.isArray(parts) && parts.length > 0;

  if (hasContent) {
    clearOverlapNoticeHide(notice);
    const signature = JSON.stringify(parts);
    if (textEl && notice._overlapSignature !== signature) {
      textEl.replaceChildren(buildOverlapNoticeFragment(parts));
      notice._overlapSignature = signature;
    }
    const wasCollapsed = notice.classList.contains("collapsed");
    if (notice.hidden) {
      notice.hidden = false;
      void notice.offsetWidth;
    }
    if (wasCollapsed) notice.classList.remove("collapsed");
    return;
  }

  if (notice.hidden || notice.classList.contains("collapsed")) return;
  notice.classList.add("collapsed");
  if (prefersReducedMotionForHeight()) {
    finishOverlapNoticeHide(notice);
    return;
  }
  const onEnd = (event) => {
    if (event.target !== notice || event.propertyName !== "grid-template-rows")
      return;
    finishOverlapNoticeHide(notice);
  };
  notice._overlapHideHandler = onEnd;
  notice.addEventListener("transitionend", onEnd);
  notice._overlapHideTimer = setTimeout(
    () => finishOverlapNoticeHide(notice),
    OVERLAP_NOTICE_HIDE_FALLBACK_MS,
  );
}

class WidgetsConfigUI {
  constructor(configManager) {
    this.configManager = configManager;
    this.draggingId = null;
    this.statusDraggingId = null;
    this.bound = false;
    this.npStatusTimer = null;
    this.npStatusRequestId = 0;
    this.npInstallCommand = "brew install nowplaying-cli";
    this.npCopyResetTimer = null;
    this.npDependencyIssue = null;
    this.dmStatusTimer = null;
    this.dmStatusRequestId = 0;
    this.dmRechecking = false;
    this.dmClearingHistory = false;
    this.oopzStatusTimer = null;
    this.oopzStatusRequestId = 0;
    this.oopzState = null;
    this.oopzRechecking = false;
    this.oopzPlatform =
      typeof configManager.platform === "string"
        ? configManager.platform
        : "";
    this.oopzSupported = WidgetUtils.isOopzSupportedPlatform(this.oopzPlatform);
    this.oopzPlatformResolved = !!this.oopzPlatform;
  }

  init() {
    if (this.bound) return;
    this.bound = true;
    this.bindOverlapNoticeLinks();
    this.bindWidgetGlobalControls();
    this.bindTodoControls();
    this.bindStatusCardsControls();
    this.bindNowPlayingControls();
    this.bindDanmakuControls();
    this.bindOopzControls();
    this.syncFromConfig();
    this.initNowPlayingStatus();
    this.initDanmakuStatus();
    this.initOopzStatus();
  }

  get widgets() {
    if (!this.configManager.config.widgets) {
      this.configManager.config.widgets = WidgetUtils.createDefaultWidgets();
    }
    return this.configManager.config.widgets;
  }

  commit() {
    this.renderOverlapNotices();
    this.configManager.scheduleSaveConfig();
  }

  bindOverlapNoticeLinks() {
    document.addEventListener("click", (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      const link =
        target instanceof Element
          ? target.closest(".widget-overlap-notice-link")
          : null;
      if (!link) return;
      const routeKey = link.dataset.overlapRoute;
      const router = this.configManager.pageRouter;
      if (!routeKey || !router || typeof router.navigate !== "function") {
        return;
      }
      if (!router.navigate(routeKey)) return;
      event.preventDefault();
    });
  }

  getOverlapRoute(widgetId) {
    const routeKey = OVERLAP_WIDGET_ROUTE_KEYS[widgetId];
    if (!routeKey) return null;
    const router = this.configManager.pageRouter;
    const route =
      router && typeof router.getRoute === "function"
        ? router.getRoute(routeKey)
        : null;
    if (route && route.path) {
      return { routeKey, href: route.path };
    }
    const navItem = document.querySelector(
      `.config-nav-item[data-route="${routeKey}"]`,
    );
    const href = navItem ? navItem.getAttribute("href") : "";
    return href ? { routeKey, href } : null;
  }

  renderOverlapNotices() {
    if (typeof WidgetUtils.getOverlapConflicts !== "function") return;
    const widgets = WidgetUtils.normalizeWidgets(this.widgets);
    let conflictWidgets = widgets;
    if (!this.isOopzSupported()) {
      conflictWidgets = {
        ...widgets,
        oopz: { ...widgets.oopz, enabled: false },
        statusCards: { ...widgets.statusCards, oopzMuteLink: false },
      };
    }
    const conflicts = WidgetUtils.getOverlapConflicts(conflictWidgets);
    const pageIds = {
      todo: "widget-overlap-todo",
      nowPlaying: "widget-overlap-now-playing",
      danmaku: "widget-overlap-danmaku",
      statusCards: "widget-overlap-status-cards",
      oopz: "widget-overlap-oopz",
    };
    Object.keys(pageIds).forEach((id) => {
      const notice = document.getElementById(pageIds[id]);
      if (!notice) return;
      const list = conflicts[id] || [];
      if (list.length === 0) {
        updateOverlapNotice(notice, null);
        return;
      }
      const anchorLabel =
        WidgetUtils.ANCHOR_LABELS[widgets[id].anchor] || widgets[id].anchor;
      const parts = [{ type: "text", text: "与 " }];
      list.forEach((item, index) => {
        if (index > 0) parts.push({ type: "text", text: "、" });
        const route = this.getOverlapRoute(item.id);
        parts.push(
          route
            ? {
                type: "link",
                label: item.label,
                href: route.href,
                routeKey: route.routeKey,
              }
            : { type: "text", text: item.label },
        );
      });
      parts.push({
        type: "text",
        text:
          " 同处" +
          anchorLabel +
          "，同时显示时可能互相遮挡。请调整对齐位置或关闭其中一个小组件的显示。",
      });
      updateOverlapNotice(notice, parts);
    });
  }

  setToggle(toggleId, active) {
    const toggle = document.getElementById(toggleId);
    if (!toggle) return;
    toggle.classList.toggle("active", !!active);
    toggle.setAttribute("aria-pressed", String(!!active));
  }

  setCheckbox(inputId, checked) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.checked = !!checked;
    const label = input.closest(".w10-checkbox");
    if (label) label.classList.toggle("w10-checkbox--checked", !!checked);
  }

  isOopzSupported() {
    return this.oopzSupported === true;
  }

  syncEnhancedControlDisabled(control) {
    if (!control) return;
    if (
      control._w10Select &&
      typeof control._w10Select._syncFromNative === "function"
    ) {
      control._w10Select._syncFromNative();
    }
    if (
      control._w10NumberInput &&
      typeof control._w10NumberInput._syncVisualState === "function"
    ) {
      control._w10NumberInput._syncVisualState();
    }
    if (
      control._w10Slider &&
      typeof control._w10Slider._syncStaticState === "function"
    ) {
      control._w10Slider._syncStaticState();
    }
  }

  /* ---------------- 全局设置共用控制 ---------------- */

  bindWidgetGlobalControls() {
    WIDGET_GLOBAL_CONTROLS.forEach(({ id, key, label }) => {
      const platformBlocked = () =>
        id === "oopz" && !this.isOopzSupported();
      const toggle = document.getElementById(
        `toggle-widget-${key}-use-global`,
      );
      if (toggle) {
        toggle.addEventListener("click", (event) => {
          event.preventDefault();
          if (platformBlocked()) return;
          const next = !this.configManager.getWidgetUseGlobal(id);
          this.configManager.setWidgetUseGlobal(id, next);
          this.syncFromConfig();
          this.commit();
        });
      }

      const toGlobal = document.getElementById(`btn-widget-${key}-to-global`);
      if (toGlobal) {
        toGlobal.addEventListener("click", async () => {
          if (platformBlocked()) return;
          if (this.configManager.getWidgetUseGlobal(id)) return;
          const confirmed = await DialogManager.showConfirmDialog({
            anchor: toGlobal,
            title: "作用为全局配置",
            message: `确定将当前配置的「${label}」设置作用为全局配置吗？`,
            detail:
              "将覆盖全局设置；开启“使用全局设置”的其他配置会同步应用该设置。",
            confirmText: "确认作用",
            cancelText: "取消",
            themeColor: this.configManager.getUiAccentColor(),
          });
          if (!confirmed) return;
          this.configManager.applyCurrentWidgetToGlobal(id);
          this.syncFromConfig();
          this.commit();
        });
      }

      const fromGlobal = document.getElementById(
        `btn-widget-${key}-from-global`,
      );
      if (fromGlobal) {
        fromGlobal.addEventListener("click", async () => {
          if (platformBlocked()) return;
          if (!this.configManager.getWidgetUseGlobal(id)) return;
          const confirmed = await DialogManager.showConfirmDialog({
            anchor: fromGlobal,
            title: "保存为当前配置的独立配置",
            message: `确定将全局的「${label}」设置保存为当前配置的独立配置吗？`,
            detail:
              "将覆盖当前配置中该组件原本保存的独立配置；全局设置和“使用全局设置”开关保持不变。",
            confirmText: "确认保存",
            cancelText: "取消",
            themeColor: this.configManager.getUiAccentColor(),
          });
          if (!confirmed) return;
          this.configManager.applyGlobalWidgetToProfile(id);
          this.syncFromConfig();
          this.commit();
        });
      }
    });
  }

  /* ---------------- Todolist ---------------- */

  bindTodoControls() {
    const todo = () => this.widgets.todo;

    const toggle = document.getElementById("toggle-widget-todo");
    if (toggle) {
      toggle.addEventListener("click", (event) => {
        event.preventDefault();
        todo().enabled = !todo().enabled;
        this.setToggle("toggle-widget-todo", todo().enabled);
        this.commit();
      });
    }

    const title = document.getElementById("widget-todo-title");
    if (title) {
      title.addEventListener("input", () => {
        todo().title = title.value.slice(0, 60);
        this.commit();
      });
    }

    const showCompleted = document.getElementById(
      "widget-todo-show-completed",
    );
    if (showCompleted) {
      showCompleted.addEventListener("change", () => {
        todo().showCompleted = showCompleted.value === "hide" ? "hide" : "keep";
        this.commit();
      });
    }

    const progressToggle = document.getElementById(
      "toggle-widget-todo-progress",
    );
    if (progressToggle) {
      progressToggle.addEventListener("click", (event) => {
        event.preventDefault();
        todo().showProgress = !todo().showProgress;
        this.setToggle("toggle-widget-todo-progress", todo().showProgress);
        this.commit();
      });
    }

    const bottomToggle = document.getElementById("toggle-widget-todo-bottom");
    if (bottomToggle) {
      bottomToggle.addEventListener("click", (event) => {
        event.preventDefault();
        todo().completedToBottom = !todo().completedToBottom;
        this.setToggle("toggle-widget-todo-bottom", todo().completedToBottom);
        this.commit();
      });
    }

    const confettiCheckbox = document.getElementById(
      "checkbox-widget-todo-confetti",
    );
    if (confettiCheckbox) {
      confettiCheckbox.addEventListener("change", () => {
        todo().confetti = confettiCheckbox.checked;
        this.setCheckbox("checkbox-widget-todo-confetti", todo().confetti);
        this.commit();
      });
    }

    this.bindTodoNumberField("widget-todo-max-visible", "maxVisible");
    this.bindTodoNumberField("widget-todo-page-duration", "pageDuration");
    this.bindTodoNumberField("widget-todo-scale", "scale");
    this.bindTodoNumberField("widget-todo-margin-x", "marginX");
    this.bindTodoNumberField("widget-todo-margin-y", "marginY");
    this.bindTodoNumberField(
      "widget-todo-opacity",
      "backgroundOpacity",
    );

    const anchor = document.getElementById("widget-todo-anchor");
    if (anchor) {
      anchor.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeTodoWidget({
          ...todo(),
          anchor: anchor.value,
        });
        this.widgets.todo = normalized;
        this.commit();
      });
    }

    const addButton = document.getElementById("btn-widget-todo-add");
    const clearButton = document.getElementById("btn-widget-todo-clear");
    if (clearButton) {
      clearButton.addEventListener("click", async () => {
        const items = todo().items;
        if (items.length === 0) return;
        const confirmed = await DialogManager.showConfirmDialog({
          anchor: clearButton,
          title: "清除全部条目？",
          message: `清除全部条目？\n将删除待办清单中的 ${items.length} 个条目。`,
          detail: "此操作无法撤销。",
          confirmText: "清除条目",
          cancelText: "取消",
          danger: true,
        });
        if (!confirmed) return;
        todo().items = [];
        this.commit();
        this.renderTodoItems();
        if (addButton) addButton.focus();
      });
    }

    if (addButton) {
      addButton.addEventListener("click", async () => {
        const text = await DialogManager.showInputDialog({
          anchor: addButton,
          title: "添加条目",
          message: "请输入计划内容：",
          placeholder: "输入计划内容",
          confirmText: "添加",
          showCancel: false,
          maxLength: 200,
          emptyMessage: "计划内容不能为空",
          themeColor: this.configManager.getUiAccentColor(),
        });
        if (!text) return;
        const items = todo().items;
        items.push({
          id: WidgetUtils.createWidgetId("task"),
          text,
          done: false,
        });
        this.commit();
        this.renderTodoItems();
        const rows = document.querySelectorAll(
          "#widget-todo-items .widget-todo-row",
        );
        const lastRow = rows[rows.length - 1];
        if (lastRow) lastRow.scrollIntoView({ block: "nearest" });
      });
    }
  }

  bindTodoNumberField(inputId, field) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener("change", () => {
      const normalized = WidgetUtils.normalizeTodoWidget({
        ...this.widgets.todo,
        [field]: input.value,
      });
      this.widgets.todo = normalized;
      input.value = String(normalized[field]);
      this.commit();
    });
  }

  renderTodoItems() {
    const container = document.getElementById("widget-todo-items");
    if (!container) return;
    const items = this.widgets.todo.items;
    const clearButton = document.getElementById("btn-widget-todo-clear");
    if (clearButton) clearButton.disabled = items.length === 0;
    container.innerHTML = "";

    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "widget-list-empty";
      empty.textContent = "还没有计划条目，点击右上方“添加条目”。";
      container.appendChild(empty);
      return;
    }

    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "widget-list-row widget-todo-row";
      row.dataset.id = item.id;
      row.draggable = true;

      const handle = document.createElement("span");
      handle.className = "widget-todo-handle";
      handle.setAttribute("aria-hidden", "true");
      handle.innerHTML = "&#xE700;";

      const checkboxLabel = document.createElement("label");
      checkboxLabel.className =
        "w10-checkbox w10-checkbox--motion" +
        (item.done ? " w10-checkbox--checked" : "");
      const checkboxInput = document.createElement("input");
      checkboxInput.type = "checkbox";
      checkboxInput.className = "w10-checkbox__input";
      checkboxInput.checked = item.done;
      checkboxInput.setAttribute("aria-label", "标记任务完成状态");
      const checkboxBox = document.createElement("span");
      checkboxBox.className = "w10-checkbox__box";
      checkboxBox.setAttribute("aria-hidden", "true");
      checkboxBox.innerHTML =
        '<svg class="w10-checkbox__icon w10-checkbox__icon--check" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8.5l4.5 4.5L14 4"/></svg>' +
        '<svg class="w10-checkbox__icon w10-checkbox__icon--minus" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8h11"/></svg>';
      checkboxLabel.appendChild(checkboxInput);
      checkboxLabel.appendChild(checkboxBox);

      checkboxInput.addEventListener("change", () => {
        item.done = checkboxInput.checked;
        checkboxLabel.classList.toggle("w10-checkbox--checked", item.done);
        this.commit();
      });

      const textInput = document.createElement("input");
      textInput.type = "text";
      textInput.className =
        "config-input w10-input w10-input--medium w10-input--motion widget-todo-text";
      textInput.maxLength = 200;
      textInput.placeholder = "输入计划内容";
      textInput.value = item.text;
      textInput.setAttribute("aria-label", "计划内容");
      textInput.addEventListener("input", () => {
        item.text = textInput.value.slice(0, 200);
        this.commit();
      });

      const actions = document.createElement("div");
      actions.className = "widget-todo-row-actions";

      const makeButton = (icon, label, handler) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "widget-icon-btn w10-button w10-button--subtle w10-button--medium w10-button--motion";
        button.title = label;
        button.setAttribute("aria-label", label);
        button.innerHTML = icon;
        button.addEventListener("click", handler);
        return button;
      };

      actions.appendChild(
        makeButton("&#xE74D;", "删除", () => {
          items.splice(index, 1);
          this.commit();
          this.renderTodoItems();
        }),
      );

      row.appendChild(handle);
      row.appendChild(checkboxLabel);
      row.appendChild(textInput);
      row.appendChild(actions);

      row.addEventListener("dragstart", (event) => {
        this.draggingId = item.id;
        row.classList.add("is-dragging");
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", item.id);
        }
      });
      row.addEventListener("dragend", () => {
        this.draggingId = null;
        row.classList.remove("is-dragging");
        container
          .querySelectorAll(".widget-todo-row")
          .forEach((node) => node.classList.remove("is-drag-over"));
      });
      row.addEventListener("dragover", (event) => {
        if (!this.draggingId || this.draggingId === item.id) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        row.classList.add("is-drag-over");
      });
      row.addEventListener("dragleave", () => {
        row.classList.remove("is-drag-over");
      });
      row.addEventListener("drop", (event) => {
        event.preventDefault();
        row.classList.remove("is-drag-over");
        if (!this.draggingId || this.draggingId === item.id) return;
        const fromIndex = items.findIndex(
          (entry) => entry.id === this.draggingId,
        );
        const toIndex = items.findIndex((entry) => entry.id === item.id);
        if (fromIndex < 0 || toIndex < 0) return;
        this.moveTodoItem(fromIndex, toIndex);
      });

      container.appendChild(row);
    });
  }

  moveTodoItem(fromIndex, toIndex) {
    const items = this.widgets.todo.items;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= items.length ||
      toIndex >= items.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const moved = items.splice(fromIndex, 1)[0];
    items.splice(toIndex, 0, moved);
    this.commit();
    this.renderTodoItems();
  }

  /* ---------------- 直播状态卡片 ---------------- */

  bindStatusCardsControls() {
    const status = () => this.widgets.statusCards;

    const addButton = document.getElementById("btn-widget-status-add");
    if (addButton) {
      addButton.addEventListener("click", async () => {
        if (status().cards.length >= WidgetUtils.STATUS_CARD_MAX_CARDS) return;
        const draft = await this.showAddStatusCardFlyout(addButton);
        if (!draft) return;
        const cards = status().cards;
        if (cards.length >= WidgetUtils.STATUS_CARD_MAX_CARDS) return;
        const card = WidgetUtils.createDefaultStatusCard();
        card.icon = WidgetUtils.normalizeStatusCardIcon(draft.icon, card.icon);
        card.text = draft.text;
        cards.push(card);
        this.commit();
        this.renderStatusCards();
        const rows = document.querySelectorAll(
          "#widget-status-cards .widget-status-row",
        );
        const lastRow = rows[rows.length - 1];
        if (lastRow) {
          lastRow.scrollIntoView({ block: "nearest" });
          const input = lastRow.querySelector(".widget-status-text");
          if (input) {
            input.focus();
            input.select();
          }
        }
      });
    }

    const anchor = document.getElementById("widget-status-anchor");
    if (anchor) {
      anchor.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeStatusCardsWidget({
          ...status(),
          anchor: anchor.value,
        });
        this.widgets.statusCards = normalized;
        anchor.value = normalized.anchor;
        this.commit();
      });
    }

    this.bindStatusNumberField("widget-status-opacity", "backgroundOpacity");
    this.bindStatusNumberField("widget-status-scale", "scale");
    this.bindStatusNumberField("widget-status-margin-x", "marginX");
    this.bindStatusNumberField("widget-status-margin-y", "marginY");
  }

  showAddStatusCardFlyout(anchor) {
    const iconPicker = this.configManager.iconPicker;
    const presets = Array.isArray(WidgetUtils.STATUS_CARD_PRESETS)
      ? WidgetUtils.STATUS_CARD_PRESETS
      : [];
    const maxLength = WidgetUtils.STATUS_CARD_TEXT_MAX_LENGTH;
    let selectedIcon = WidgetUtils.STATUS_CARD_DEFAULT_ICON;

    return DialogManager._showFlyoutDialog({
      anchor,
      title: "添加卡片",
      cancelValue: null,
      themeColor: this.configManager.getUiAccentColor(),
      isNestedTarget: (target) =>
        target instanceof Element && !!target.closest(".icon-picker-popover"),
      hasNestedOverlay: () => !!(iconPicker && iconPicker.activePicker),
      onDispose: () => {
        if (iconPicker && iconPicker.activePicker) {
          iconPicker.closePicker({ restoreFocus: false });
        }
      },
      build: (content, footer, finish) => {
        let textInput = null;
        let previewGlyph = null;
        const presetButtons = [];
        const form = document.createElement("div");
        form.className = "status-add-form";

        const glyphFor = (icon) =>
          String.fromCodePoint(
            parseInt(WidgetUtils.getStatusCardIconCode(icon), 16),
          );

        const syncPresetState = () => {
          const text = textInput ? textInput.value.trim() : "";
          presetButtons.forEach(({ button, preset }) => {
            const active =
              selectedIcon ===
                WidgetUtils.normalizeStatusCardIcon(
                  preset.icon,
                  WidgetUtils.STATUS_CARD_DEFAULT_ICON,
                ) && text === preset.text;
            button.classList.toggle("is-selected", active);
            button.setAttribute("aria-pressed", String(active));
          });
        };

        const presetField = document.createElement("div");
        presetField.className = "status-add-field";
        const presetLabel = document.createElement("div");
        presetLabel.className = "status-add-label";
        presetLabel.textContent = "预设";
        const presetGroup = document.createElement("div");
        presetGroup.className = "status-add-presets";
        presetGroup.setAttribute("role", "group");
        presetGroup.setAttribute("aria-label", "预设");

        presets.forEach((preset) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "status-preset-tile";
          button.setAttribute("aria-pressed", "false");
          button.title = "使用预设：" + preset.label;

          const glyph = document.createElement("span");
          glyph.className = "status-preset-glyph";
          glyph.setAttribute("aria-hidden", "true");
          glyph.textContent = glyphFor(preset.icon);
          const label = document.createElement("span");
          label.textContent = preset.label;
          button.appendChild(glyph);
          button.appendChild(label);

          button.addEventListener("click", () => {
            selectedIcon = WidgetUtils.normalizeStatusCardIcon(
              preset.icon,
              selectedIcon,
            );
            if (previewGlyph) previewGlyph.textContent = glyphFor(selectedIcon);
            if (textInput) textInput.value = preset.text;
            syncPresetState();
          });

          presetButtons.push({ button, preset });
          presetGroup.appendChild(button);
        });

        presetField.appendChild(presetLabel);
        presetField.appendChild(presetGroup);
        form.appendChild(presetField);

        const iconField = document.createElement("div");
        iconField.className = "status-add-field";
        const iconLabel = document.createElement("div");
        iconLabel.className = "status-add-label";
        iconLabel.textContent = "图标";
        const iconRow = document.createElement("div");
        iconRow.className = "icon-field";
        const preview = document.createElement("div");
        preview.className = "icon-field-preview";
        preview.setAttribute("aria-hidden", "true");
        previewGlyph = document.createElement("span");
        previewGlyph.className = "icon-field-preview-glyph";
        previewGlyph.textContent = glyphFor(selectedIcon);
        preview.appendChild(previewGlyph);

        const iconActions = document.createElement("div");
        iconActions.className = "icon-field-actions";
        const pickerButton = document.createElement("button");
        pickerButton.type = "button";
        pickerButton.className =
          "icon-field-select icon-picker-trigger w10-button w10-button--standard w10-button--medium w10-button--motion";
        pickerButton.textContent = "选择图标";
        pickerButton.setAttribute("aria-haspopup", "dialog");
        pickerButton.setAttribute("aria-expanded", "false");
        pickerButton.addEventListener("click", (event) => {
          event.stopPropagation();
          if (!iconPicker || typeof iconPicker.openIconPicker !== "function") {
            return;
          }
          if (iconPicker.activePicker) {
            iconPicker.closePicker({ restoreFocus: true });
            return;
          }
          iconPicker.openIconPicker(pickerButton, {
            selectedCode: WidgetUtils.getStatusCardIconCode(selectedIcon),
            onSelect: (entity) => {
              selectedIcon = WidgetUtils.normalizeStatusCardIcon(
                entity,
                selectedIcon,
              );
              previewGlyph.textContent = glyphFor(selectedIcon);
              syncPresetState();
            },
          });
        });
        iconActions.appendChild(pickerButton);
        iconRow.appendChild(preview);
        iconRow.appendChild(iconActions);
        iconField.appendChild(iconLabel);
        iconField.appendChild(iconRow);
        form.appendChild(iconField);

        const textField = document.createElement("div");
        textField.className = "status-add-field";
        const textLabel = document.createElement("label");
        textLabel.className = "status-add-label";
        textLabel.textContent = "文本";
        textInput = document.createElement("input");
        textInput.type = "text";
        const textId =
          "status-add-text-" +
          Date.now().toString(36) +
          "-" +
          Math.random().toString(36).slice(2, 6);
        textInput.id = textId;
        textLabel.htmlFor = textId;
        textInput.className =
          "w10-input w10-input--medium w10-input--motion app-modal-input status-add-text";
        textInput.maxLength = maxLength;
        textInput.placeholder = "例如：闭麦中";
        textInput.setAttribute("autocomplete", "off");
        textInput.setAttribute("spellcheck", "false");
        textInput.setAttribute("aria-label", "卡片文本");
        const textHint = document.createElement("div");
        textHint.className = "status-add-hint";
        textHint.textContent =
          "最多 " + maxLength + " 个字；留空时只显示图标。";

        const submit = () => {
          finish({
            icon: selectedIcon,
            text: textInput.value.trim().slice(0, maxLength),
          });
        };

        textInput.addEventListener("input", syncPresetState);
        textInput.addEventListener("keydown", (event) => {
          if (
            event.key === "Enter" &&
            !event.isComposing &&
            event.keyCode !== 229
          ) {
            event.preventDefault();
            submit();
          }
        });

        textField.appendChild(textLabel);
        textField.appendChild(textInput);
        textField.appendChild(textHint);
        form.appendChild(textField);
        content.appendChild(form);

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className =
          "w10-button w10-button--standard w10-button--medium w10-button--motion";
        cancelBtn.textContent = "取消";
        cancelBtn.addEventListener("click", () => finish(null));

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className =
          "w10-button w10-button--accent w10-button--medium w10-button--motion";
        confirmBtn.textContent = "添加";
        confirmBtn.addEventListener("click", submit);

        footer.appendChild(cancelBtn);
        footer.appendChild(confirmBtn);

        syncPresetState();
        return { focusEl: textInput };
      },
    });
  }

  bindStatusNumberField(inputId, field) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener("change", () => {
      const normalized = WidgetUtils.normalizeStatusCardsWidget({
        ...this.widgets.statusCards,
        [field]: input.value,
      });
      this.widgets.statusCards = normalized;
      input.value = String(normalized[field]);
      this.commit();
    });
  }

  moveStatusCard(fromIndex, toIndex) {
    const cards = this.widgets.statusCards.cards;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= cards.length ||
      toIndex >= cards.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const moved = cards.splice(fromIndex, 1)[0];
    cards.splice(toIndex, 0, moved);
    this.commit();
    this.renderStatusCards();
  }

  renderOopzMuteLockedStatusRow(container) {
    const status = this.widgets.statusCards;
    const row = document.createElement("div");
    row.className = "widget-list-row widget-status-row is-linked";
    row.dataset.id = "oopz-mute-link";

    const handle = document.createElement("span");
    handle.className = "widget-todo-handle";
    handle.setAttribute("aria-hidden", "true");
    handle.innerHTML = "&#xE72E;";

    const iconButton = document.createElement("button");
    iconButton.type = "button";
    iconButton.disabled = true;
    iconButton.className =
      "widget-status-icon-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
    iconButton.setAttribute("aria-label", "闭麦卡片图标（由语音面板设置）");
    iconButton.setAttribute("aria-disabled", "true");
    const glyph = document.createElement("span");
    glyph.className = "widget-status-glyph";
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = String.fromCodePoint(
      parseInt(
        WidgetUtils.getStatusCardIconCode(status.oopzMuteLinkIcon),
        16,
      ),
    );
    iconButton.appendChild(glyph);

    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.disabled = true;
    textInput.className =
      "config-input w10-input w10-input--medium w10-input--motion widget-todo-text widget-status-text";
    textInput.maxLength = WidgetUtils.STATUS_CARD_TEXT_MAX_LENGTH;
    textInput.placeholder = "例如：闭麦中";
    textInput.value = status.oopzMuteLinkText;
    textInput.setAttribute("aria-label", "闭麦卡片文本（由语音面板设置）");
    textInput.setAttribute("aria-disabled", "true");

    const visible = document.createElement("div");
    visible.className = "widget-status-visible";
    const visibleLabel = document.createElement("span");
    visibleLabel.className = "widget-status-visible-label";
    visibleLabel.textContent = "自动显示";
    visible.appendChild(visibleLabel);

    const actions = document.createElement("div");
    actions.className = "widget-todo-row-actions";
    const badge = document.createElement("span");
    badge.className = "widget-status-linked-badge";
    badge.textContent = "语音联动";
    actions.appendChild(badge);

    row.appendChild(handle);
    row.appendChild(iconButton);
    row.appendChild(textInput);
    row.appendChild(visible);
    row.appendChild(actions);
    container.appendChild(row);
  }

  renderStatusCards() {
    const container = document.getElementById("widget-status-cards");
    if (!container) return;
    const cards = this.widgets.statusCards.cards;
    const addButton = document.getElementById("btn-widget-status-add");
    const reachedMax = cards.length >= WidgetUtils.STATUS_CARD_MAX_CARDS;
    if (addButton) {
      addButton.disabled = reachedMax;
    }
    container.innerHTML = "";

    const showMuteLink =
      this.isOopzSupported() && this.widgets.statusCards.oopzMuteLink;
    if (showMuteLink) {
      this.renderOopzMuteLockedStatusRow(container);
    }

    if (cards.length === 0 && !showMuteLink) {
      const empty = document.createElement("div");
      empty.className = "widget-list-empty";
      empty.textContent = "还没有状态卡片，点击右上方“添加卡片”开始创建。";
      container.appendChild(empty);
      return;
    }

    const iconPicker = this.configManager.iconPicker;

    cards.forEach((card, index) => {
      const row = document.createElement("div");
      row.className =
        "widget-list-row widget-status-row" +
        (card.enabled ? "" : " is-card-hidden");
      row.dataset.id = card.id;
      row.draggable = true;

      const handle = document.createElement("span");
      handle.className = "widget-todo-handle";
      handle.setAttribute("aria-hidden", "true");
      handle.innerHTML = "&#xE700;";

      const iconButton = document.createElement("button");
      iconButton.type = "button";
      iconButton.className =
        "widget-status-icon-btn icon-picker-trigger w10-button w10-button--standard w10-button--medium w10-button--motion";
      iconButton.title = "选择图标";
      iconButton.setAttribute("aria-label", "选择图标");
      iconButton.setAttribute("aria-haspopup", "dialog");
      iconButton.setAttribute("aria-expanded", "false");
      const glyph = document.createElement("span");
      glyph.className = "widget-status-glyph";
      glyph.setAttribute("aria-hidden", "true");
      glyph.textContent = String.fromCodePoint(
        parseInt(WidgetUtils.getStatusCardIconCode(card.icon), 16),
      );
      iconButton.appendChild(glyph);
      iconButton.addEventListener("click", (event) => {
        event.stopPropagation();
        if (!iconPicker || typeof iconPicker.openIconPicker !== "function") {
          return;
        }
        iconPicker.openIconPicker(iconButton, {
          selectedCode: WidgetUtils.getStatusCardIconCode(card.icon),
          onSelect: (entity) => {
            const nextIcon = WidgetUtils.normalizeStatusCardIcon(
              entity,
              card.icon,
            );
            card.icon = nextIcon;
            glyph.textContent = String.fromCodePoint(
              parseInt(WidgetUtils.getStatusCardIconCode(nextIcon), 16),
            );
            this.commit();
          },
        });
      });

      const textInput = document.createElement("input");
      textInput.type = "text";
      textInput.className =
        "config-input w10-input w10-input--medium w10-input--motion widget-todo-text widget-status-text";
      textInput.maxLength = WidgetUtils.STATUS_CARD_TEXT_MAX_LENGTH;
      textInput.placeholder = "例如：闭麦中";
      textInput.value = card.text;
      textInput.setAttribute("aria-label", "卡片文本");
      textInput.addEventListener("input", () => {
        card.text = textInput.value.slice(
          0,
          WidgetUtils.STATUS_CARD_TEXT_MAX_LENGTH,
        );
        this.commit();
      });
      textInput.addEventListener("blur", () => {
        const trimmed = textInput.value.trim();
        if (trimmed !== textInput.value) {
          textInput.value = trimmed;
          card.text = trimmed;
          this.commit();
        }
      });

      const visible = document.createElement("div");
      visible.className = "widget-status-visible";
      const visibleLabel = document.createElement("span");
      visibleLabel.className = "widget-status-visible-label";
      visibleLabel.textContent = "显示";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "toggle-switch" + (card.enabled ? " active" : "");
      toggle.setAttribute("aria-pressed", String(card.enabled));
      toggle.setAttribute("aria-label", "在画面中显示");
      toggle.addEventListener("click", (event) => {
        event.preventDefault();
        card.enabled = !card.enabled;
        toggle.classList.toggle("active", card.enabled);
        toggle.setAttribute("aria-pressed", String(card.enabled));
        row.classList.toggle("is-card-hidden", !card.enabled);
        this.commit();
      });
      visible.appendChild(visibleLabel);
      visible.appendChild(toggle);

      const actions = document.createElement("div");
      actions.className = "widget-todo-row-actions";
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className =
        "widget-icon-btn w10-button w10-button--subtle w10-button--medium w10-button--motion";
      deleteButton.setAttribute("aria-label", "删除卡片");
      deleteButton.innerHTML = "&#xE74D;";
      deleteButton.addEventListener("click", () => {
        const currentIndex = cards.findIndex((entry) => entry.id === card.id);
        if (currentIndex < 0) return;
        cards.splice(currentIndex, 1);
        this.commit();
        this.renderStatusCards();
      });
      actions.appendChild(deleteButton);

      row.appendChild(handle);
      row.appendChild(iconButton);
      row.appendChild(textInput);
      row.appendChild(visible);
      row.appendChild(actions);

      row.addEventListener("dragstart", (event) => {
        this.statusDraggingId = card.id;
        row.classList.add("is-dragging");
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", card.id);
        }
      });
      row.addEventListener("dragend", () => {
        this.statusDraggingId = null;
        row.classList.remove("is-dragging");
        container
          .querySelectorAll(".widget-status-row")
          .forEach((node) => node.classList.remove("is-drag-over"));
      });
      row.addEventListener("dragover", (event) => {
        if (!this.statusDraggingId || this.statusDraggingId === card.id) {
          return;
        }
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        row.classList.add("is-drag-over");
      });
      row.addEventListener("dragleave", () => {
        row.classList.remove("is-drag-over");
      });
      row.addEventListener("drop", (event) => {
        event.preventDefault();
        row.classList.remove("is-drag-over");
        if (!this.statusDraggingId || this.statusDraggingId === card.id) {
          return;
        }
        const fromIndex = cards.findIndex(
          (entry) => entry.id === this.statusDraggingId,
        );
        const toIndex = cards.findIndex((entry) => entry.id === card.id);
        if (fromIndex < 0 || toIndex < 0) return;
        this.statusDraggingId = null;
        this.moveStatusCard(fromIndex, toIndex);
      });

      container.appendChild(row);
    });
  }

  /* ---------------- Now Playing ---------------- */

  bindNowPlayingControls() {
    const np = () => this.widgets.nowPlaying;

    const toggle = document.getElementById("toggle-widget-now-playing");
    if (toggle) {
      toggle.addEventListener("click", (event) => {
        event.preventDefault();
        np().enabled = !np().enabled;
        this.setToggle("toggle-widget-now-playing", np().enabled);
        this.commit();
        if (np().enabled) {
          this.refreshNowPlayingStatus({ notify: true });
        }
      });
    }

    const mode = document.getElementById("widget-np-mode");
    if (mode) {
      mode.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          mode: mode.value,
        });
        this.widgets.nowPlaying = normalized;
        this.syncNowPlayingMode();
        this.commit();
      });
    }

    const duration = document.getElementById("widget-np-duration");
    if (duration) {
      duration.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          popupDuration: duration.value,
        });
        this.widgets.nowPlaying = normalized;
        duration.value = String(normalized.popupDuration);
        this.commit();
      });
    }

    const flyoutDirection = document.getElementById(
      "widget-np-flyout-direction",
    );
    if (flyoutDirection) {
      flyoutDirection.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          flyoutDirection: flyoutDirection.value,
        });
        this.widgets.nowPlaying = normalized;
        flyoutDirection.value = normalized.flyoutDirection;
        this.commit();
      });
    }

    const flyoutTrigger = document.getElementById("widget-np-flyout-trigger");
    if (flyoutTrigger) {
      flyoutTrigger.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          flyoutPlaybackTrigger: flyoutTrigger.value,
        });
        this.widgets.nowPlaying = normalized;
        flyoutTrigger.value = normalized.flyoutPlaybackTrigger;
        this.commit();
      });
    }

    const pauseToggle = document.getElementById("toggle-widget-np-pause-hide");
    if (pauseToggle) {
      pauseToggle.addEventListener("click", (event) => {
        event.preventDefault();
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          pauseAutoHide: !np().pauseAutoHide,
        });
        this.widgets.nowPlaying = normalized;
        this.setToggle("toggle-widget-np-pause-hide", normalized.pauseAutoHide);
        this.syncNowPlayingMode();
        this.commit();
      });
    }

    this.bindNowPlayingNumberField(
      "widget-np-pause-delay",
      "pauseHideDelay",
    );

    const scrollPreset = document.getElementById("widget-np-scroll-preset");
    if (scrollPreset) {
      scrollPreset.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          scrollPreset: scrollPreset.value,
        });
        this.widgets.nowPlaying = normalized;
        scrollPreset.value = normalized.scrollPreset;
        this.commit();
      });
    }

    const expandedScrollPreset = document.getElementById(
      "widget-np-expanded-scroll-preset",
    );
    if (expandedScrollPreset) {
      expandedScrollPreset.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          expandedScrollPreset: expandedScrollPreset.value,
        });
        this.widgets.nowPlaying = normalized;
        expandedScrollPreset.value = normalized.expandedScrollPreset;
        this.commit();
      });
    }

    const controlsToggle = document.getElementById("toggle-widget-np-controls");
    if (controlsToggle) {
      controlsToggle.addEventListener("click", (event) => {
        event.preventDefault();
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          showControls: !np().showControls,
        });
        this.widgets.nowPlaying = normalized;
        this.setToggle("toggle-widget-np-controls", normalized.showControls);
        this.commit();
      });
    }

    this.bindNowPlayingNumberField("widget-np-scale", "scale");
    this.bindNowPlayingNumberField("widget-np-margin-x", "marginX");
    this.bindNowPlayingNumberField("widget-np-margin-y", "marginY");
    this.bindNowPlayingNumberField(
      "widget-np-opacity",
      "backgroundOpacity",
    );
    this.bindNowPlayingNumberField(
      "widget-np-expanded-opacity",
      "expandedBackgroundOpacity",
    );

    const anchor = document.getElementById("widget-np-anchor");
    if (anchor) {
      anchor.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          anchor: anchor.value,
        });
        this.widgets.nowPlaying = normalized;
        this.syncNowPlayingMode();
        this.commit();
      });
    }

    const demoButton = document.getElementById("btn-widget-np-demo");
    if (demoButton) {
      demoButton.addEventListener("click", () => {
        const frames = document.querySelectorAll(
          "#preview-frame, #preview-frame-large",
        );
        frames.forEach((frame) => {
          if (frame.contentWindow) {
            frame.contentWindow.postMessage(
              { type: "obs-widget-demo-track" },
              window.location.origin,
            );
          }
        });
      });
    }
  }

  initNowPlayingStatus() {
    const runtime = document.getElementById("widget-np-runtime");
    if (!runtime) return;

    const recheck = document.getElementById("btn-widget-np-recheck");
    if (recheck) {
      recheck.addEventListener("click", () => this.recheckNowPlaying());
    }

    const copy = document.getElementById("btn-widget-np-copy");
    if (copy) {
      copy.addEventListener("click", () => this.copyInstallCommand());
    }

    this.refreshNowPlayingStatus();
    if (!this.npStatusTimer) {
      this.npStatusTimer = setInterval(() => {
        if (document.hidden) return;
        this.refreshNowPlayingStatus();
      }, 3000);
    }
  }

  async refreshNowPlayingStatus(options) {
    if (!this.configManager.apiService) return null;
    const opts = options || {};
    const requestId = ++this.npStatusRequestId;
    try {
      const status = await this.configManager.apiService.getNowPlayingStatus();
      if (requestId !== this.npStatusRequestId) return null;
      this.renderNowPlayingStatus(status);
      this.noteNowPlayingDependency(status, opts.notify === true);
      return status;
    } catch (error) {
      // 状态接口不可用时保持默认提示，不影响其他配置
      return null;
    }
  }

  noteNowPlayingDependency(status, forceNotify) {
    const data = status && typeof status === "object" ? status : {};
    const state = data.state || {};
    const reason = data.reason || state.reason || "";
    const isIssue =
      reason === "dependency-missing" || reason === "backend-error";
    const previousIssue = this.npDependencyIssue;
    const notificationManager = this.configManager.notificationManager;
    const themeColor = this.configManager.getUiAccentColor();

    if (isIssue) {
      const enabled = !!(this.widgets.nowPlaying && this.widgets.nowPlaying.enabled);
      if (!enabled && !forceNotify) return;
      if (previousIssue === reason && !forceNotify) return;
      this.npDependencyIssue = reason;
      if (notificationManager) {
        notificationManager.showNowPlayingDependencyNotification(
          reason === "backend-error" ? "error" : "missing",
          themeColor,
          data.platform,
        );
      }
      return;
    }

    this.npDependencyIssue = null;
    const isReady = data.supported !== false && reason !== "unsupported-platform";
    if (isReady && (previousIssue || (forceNotify && reason !== "unsupported-platform"))) {
      if (notificationManager) {
        notificationManager.showNowPlayingDependencyNotification(
          "ready",
          themeColor,
          data.platform,
        );
      }
    }
  }

  async recheckNowPlaying() {
    const api = this.configManager.apiService;
    if (!api) return;
    const button = document.getElementById("btn-widget-np-recheck");
    const originalText = button ? button.textContent : "";
    if (button) {
      button.disabled = true;
      button.textContent = "检测中…";
    }
    const requestId = ++this.npStatusRequestId;
    try {
      const status = await api.recheckNowPlaying();
      if (requestId === this.npStatusRequestId) {
        this.renderNowPlayingStatus(status);
        this.noteNowPlayingDependency(status, true);
      }
    } catch (error) {
      // 忽略网络错误，保留当前引导
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  }

  copyInstallCommand() {
    const command = this.npInstallCommand || "brew install nowplaying-cli";
    const button = document.getElementById("btn-widget-np-copy");
    const markCopied = () => {
      if (!button) return;
      button.textContent = "已复制";
      if (this.npCopyResetTimer) clearTimeout(this.npCopyResetTimer);
      this.npCopyResetTimer = setTimeout(() => {
        button.textContent = "复制";
        this.npCopyResetTimer = null;
      }, 1800);
    };

    const fallbackCopy = () => {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = command;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        markCopied();
      } catch (error) {
        // 复制失败时保持按钮文案
      }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(command).then(markCopied, fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  renderNowPlayingStatus(status) {
    const runtime = document.getElementById("widget-np-runtime");
    if (!runtime) return;
    const startHeight = runtime.hidden
      ? 0
      : runtime.getBoundingClientRect().height;
    try {
      this.applyNowPlayingStatus(runtime, status);
    } finally {
      animateRuntimeHeight(runtime, startHeight);
    }
  }

  applyNowPlayingStatus(runtime, status) {
    const data = status && typeof status === "object" ? status : {};
    const platform = data.platform || "";
    const dependency = data.dependency || null;
    const state = data.state || {};
    let reason = data.reason || state.reason || "";

    this.applyNowPlayingPlatformHint(platform);

    const icon = document.getElementById("widget-np-runtime-icon");
    const text = document.getElementById("widget-np-runtime-text");
    const detail = document.getElementById("widget-np-runtime-detail");
    const retry = document.getElementById("btn-widget-np-recheck");
    const guide = document.getElementById("widget-np-runtime-guide");
    const desc = document.getElementById("widget-np-runtime-desc");
    const commandEl = document.getElementById("widget-np-install-command");
    const download = document.getElementById("widget-np-download-link");
    const docs = document.getElementById("widget-np-docs-link");

    const playbackIcons = {
      "\uE768":
        '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.6v12.8a.75.75 0 0 0 1.14.64l10.1-6.4a.75.75 0 0 0 0-1.28L9.14 4.96A.75.75 0 0 0 8 5.6Z"/></svg>',
      "\uE769":
        '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="7.5" y="5.5" width="3.4" height="13" rx="0.8"/><rect x="13.1" y="5.5" width="3.4" height="13" rx="0.8"/></svg>',
    };
    const setStatus = (className, glyph, heading, detailText) => {
      runtime.classList.remove("is-ok", "is-warning", "is-info");
      if (className) runtime.classList.add(className);
      if (icon) {
        const svg = playbackIcons[glyph];
        if (svg) icon.innerHTML = svg;
        else icon.textContent = glyph;
      }
      if (text) text.textContent = heading;
      if (detail) {
        detail.textContent = detailText || "";
        detail.hidden = !detailText;
      }
    };
    const setGuide = (visible) => {
      if (guide) guide.hidden = !visible;
    };
    const setRetry = (visible) => {
      if (retry) retry.hidden = !visible;
    };
    const setLinks = (dependencyInfo) => {
      if (download && dependencyInfo && dependencyInfo.downloadUrl) {
        download.href = dependencyInfo.downloadUrl;
      }
      if (docs && dependencyInfo && dependencyInfo.docsUrl) {
        docs.href = dependencyInfo.docsUrl;
      }
    };

    if (download) {
      download.textContent = platform === "darwin" ? "下载 nowplaying-cli" : "查看安装说明";
    }
    setLinks(dependency);

    if (!data.supported || reason === "unsupported-platform") {
      setStatus(
        "is-info",
        "\uE946",
        "当前系统暂不支持正在播放",
        "Windows 使用系统媒体控件（SMTC），macOS 需要 nowplaying-cli。",
      );
      setGuide(false);
      setRetry(false);
      runtime.hidden = false;
      return;
    }

    const installed = !!(dependency && dependency.installed);
    if (reason === "dependency-missing" && installed) {
      reason = "waiting";
    }

    if (reason === "dependency-missing") {
      setStatus(
        "is-warning",
        "\uE7BA",
        "未检测到 nowplaying-cli",
        "暂时无法读取正在播放信息，请先完成安装。",
      );
      setGuide(true);
      setRetry(true);
      if (desc) {
        desc.textContent =
          "需要 nowplaying-cli 2.0 或更高版本，可通过 Homebrew 安装或从 GitHub 下载：";
      }
      this.npInstallCommand =
        (dependency && dependency.installCommand) ||
        "brew install nowplaying-cli";
      if (commandEl) commandEl.textContent = this.npInstallCommand;
      runtime.hidden = false;
      return;
    }

    if (reason === "backend-error") {
      setStatus(
        "is-warning",
        "\uE7BA",
        "nowplaying-cli 运行异常",
        "请检查版本或重新安装，然后重新检测。",
      );
      setGuide(true);
      setRetry(true);
      const diagnostic = state.diagnostic ? `（${state.diagnostic}）` : "";
      if (desc) {
        desc.textContent =
          `请确认版本不低于 2.0，或尝试升级${diagnostic}：`;
      }
      this.npInstallCommand =
        (dependency && dependency.upgradeCommand) ||
        "brew upgrade nowplaying-cli";
      if (commandEl) commandEl.textContent = this.npInstallCommand;
      runtime.hidden = false;
      return;
    }

    if (state.available) {
      const playing = state.playbackStatus === "Playing";
      const title = state.title || "未知曲目";
      const artist = state.artist ? ` — ${state.artist}` : "";
      setStatus(
        "is-ok",
        playing ? "\uE768" : "\uE769",
        playing ? "正在播放" : "已暂停",
        `${title}${artist}`,
      );
      setGuide(false);
      setRetry(false);
      runtime.hidden = false;
      return;
    }

    if (reason === "no-session") {
      setStatus(
        "is-ok",
        "\uE73E",
        "已连接",
        "当前没有正在播放的内容",
      );
    } else if (platform === "darwin" && installed) {
      setStatus(
        "is-ok",
        "\uE73E",
        "已检测到 nowplaying-cli",
        "等待开始播放",
      );
    } else {
      setStatus("is-ok", "\uE73E", "已就绪", "等待播放");
    }
    setGuide(false);
    setRetry(false);
    runtime.hidden = false;
  }

  applyNowPlayingPlatformHint(platform) {
    const hint = document.getElementById("widget-np-platform-hint");
    if (!hint) return;
    if (platform === "darwin") {
      hint.textContent = "读取 macOS 正在播放信息，需在同一台 Mac 上运行服务。";
    } else if (platform === "win32") {
      hint.textContent = "读取 Windows 媒体控件（SMTC）信息，需在同一台电脑上运行服务。";
    } else if (platform) {
      hint.textContent = "当前系统暂不支持正在播放。";
    }
  }

  bindNowPlayingNumberField(inputId, field) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener("change", () => {
      const normalized = WidgetUtils.normalizeNowPlayingWidget({
        ...this.widgets.nowPlaying,
        [field]: input.value,
      });
      this.widgets.nowPlaying = normalized;
      input.value = String(normalized[field]);
      this.commit();
    });
  }

  syncNowPlayingMode() {
    const np = this.widgets.nowPlaying;
    const mode = np.mode;
    const isFlyout = mode === "flyout";
    const durationSection = document.getElementById(
      "widget-np-duration-section",
    );
    const duration = document.getElementById("widget-np-duration");
    const directionSection = document.getElementById(
      "widget-np-flyout-direction-section",
    );
    const direction = document.getElementById(
      "widget-np-flyout-direction",
    );
    const triggerSection = document.getElementById(
      "widget-np-flyout-trigger-section",
    );
    const trigger = document.getElementById("widget-np-flyout-trigger");
    const scrollSection = document.getElementById("widget-np-scroll-section");
    const scrollPreset = document.getElementById("widget-np-scroll-preset");
    const expandedScrollSection = document.getElementById(
      "widget-np-expanded-scroll-section",
    );
    const expandedScrollPreset = document.getElementById(
      "widget-np-expanded-scroll-preset",
    );
    const opacitySection = document.getElementById("widget-np-opacity-section");
    const opacity = document.getElementById("widget-np-opacity");
    const pauseSection = document.getElementById("widget-np-pause-section");
    const pauseToggle = document.getElementById(
      "toggle-widget-np-pause-hide",
    );
    const pauseDelaySection = document.getElementById(
      "widget-np-pause-delay-section",
    );
    const pauseDelay = document.getElementById("widget-np-pause-delay");
    const usesPopup = mode === "popup" || isFlyout;
    const usesMini = mode === "popup" || mode === "strip";
    const usesExpandedScroll =
      mode === "popup" || isFlyout || mode === "always";
    const showPauseHide = !isFlyout;

    if (durationSection) durationSection.hidden = !usesPopup;
    if (duration) duration.disabled = !usesPopup;
    if (directionSection) directionSection.hidden = !isFlyout;
    if (direction) direction.disabled = !isFlyout;
    if (triggerSection) triggerSection.hidden = !isFlyout;
    if (trigger) trigger.disabled = !isFlyout;
    if (scrollSection) scrollSection.hidden = !usesMini;
    if (scrollPreset) scrollPreset.disabled = !usesMini;
    if (expandedScrollSection) {
      expandedScrollSection.hidden = !usesExpandedScroll;
    }
    if (expandedScrollPreset) {
      expandedScrollPreset.disabled = !usesExpandedScroll;
      expandedScrollPreset.value = np.expandedScrollPreset;
    }
    if (opacitySection) opacitySection.hidden = !usesMini;
    if (opacity) opacity.disabled = !usesMini;
    if (pauseSection) pauseSection.hidden = !showPauseHide;
    if (pauseToggle) pauseToggle.disabled = !showPauseHide;
    if (pauseDelaySection) {
      pauseDelaySection.hidden = !showPauseHide || !np.pauseAutoHide;
    }
    if (pauseDelay) {
      pauseDelay.disabled = !showPauseHide || !np.pauseAutoHide;
    }
    if (direction) {
      const anchor = np.anchor || "bottom-left";
      const verticalLabel = anchor.indexOf("top") === 0 ? "向下" : "向上";
      const horizontalLabel = anchor.indexOf("left") >= 0 ? "向右" : "向左";
      const verticalOption = direction.querySelector(
        'option[value="vertical"]',
      );
      const horizontalOption = direction.querySelector(
        'option[value="horizontal"]',
      );
      if (verticalOption) verticalOption.textContent = verticalLabel;
      if (horizontalOption) horizontalOption.textContent = horizontalLabel;
      direction.value = np.flyoutDirection;
    }
    if (trigger) trigger.value = np.flyoutPlaybackTrigger;
  }

  /* ---------------- Bilibili 评论栏 ---------------- */

  getDanmaku() {
    if (!this.widgets.danmaku) {
      this.widgets.danmaku = WidgetUtils.createDefaultDanmakuWidget();
    }
    return this.widgets.danmaku;
  }

  applyDanmakuPatch(patch) {
    const normalized = WidgetUtils.normalizeDanmakuWidget({
      ...this.getDanmaku(),
      ...patch,
    });
    this.widgets.danmaku = normalized;
    return normalized;
  }

  bindDanmakuControls() {
    const toggle = document.getElementById("toggle-widget-danmaku");
    if (toggle) {
      toggle.addEventListener("click", (event) => {
        event.preventDefault();
        const normalized = this.applyDanmakuPatch({
          enabled: !this.getDanmaku().enabled,
        });
        this.setToggle("toggle-widget-danmaku", normalized.enabled);
        this.commit();
        this.refreshDanmakuStatus();
      });
    }

    const provider = document.getElementById("widget-dm-provider");
    if (provider) {
      provider.addEventListener("change", () => {
        const normalized = this.applyDanmakuPatch({
          provider: provider.value,
        });
        provider.value = normalized.provider;
        this.commit();
        this.refreshDanmakuStatus();
      });
    }

    const url = document.getElementById("widget-dm-url");
    if (url) {
      url.addEventListener("change", () => {
        const normalized = this.applyDanmakuPatch({
          blivechatUrl: url.value,
        });
        url.value = normalized.blivechatUrl;
        this.commit();
        this.refreshDanmakuStatus();
      });
    }

    const room = document.getElementById("widget-dm-room");
    if (room) {
      let roomComposing = false;
      const syncRoom = () => {
        const normalized = this.applyDanmakuPatch({
          roomId: room.value,
        });
        if (room.value !== normalized.roomId) {
          room.value = normalized.roomId;
        }
        this.commit();
      };
      room.addEventListener("compositionstart", () => {
        roomComposing = true;
      });
      room.addEventListener("compositionend", () => {
        roomComposing = false;
        syncRoom();
      });
      room.addEventListener("input", () => {
        if (roomComposing) return;
        syncRoom();
      });
      room.addEventListener("change", () => {
        if (!roomComposing) syncRoom();
        this.refreshDanmakuStatus();
      });
    }

    const switchBindings = [
      ["toggle-widget-dm-show-gifts", "showGifts"],
      ["toggle-widget-dm-merge-gifts", "mergeGifts"],
      ["toggle-widget-dm-show-guards", "showGuards"],
      ["toggle-widget-dm-show-avatar", "showAvatar"],
      ["toggle-widget-dm-hide-username", "hideUsername"],
      ["toggle-widget-dm-persist-history", "persistHistory"],
    ];
    switchBindings.forEach(([id, field]) => {
      const element = document.getElementById(id);
      if (!element) return;
      element.addEventListener("click", (event) => {
        event.preventDefault();
        const normalized = this.applyDanmakuPatch({
          [field]: !this.getDanmaku()[field],
        });
        this.setToggle(id, normalized[field]);
        this.commit();
        this.syncClearHistoryButton();
      });
    });

    const clearHistoryButton = document.getElementById(
      "btn-widget-dm-clear-history",
    );
    if (clearHistoryButton) {
      clearHistoryButton.addEventListener("click", () => {
        this.clearDanmakuHistory(clearHistoryButton);
      });
    }

    this.bindDanmakuNumberField("widget-dm-max-visible", "maxVisible");
    this.bindDanmakuNumberField("widget-dm-chat-duration", "chatDuration");
    this.bindDanmakuNumberField("widget-dm-guard-duration", "guardDuration");
    this.bindDanmakuNumberField("widget-dm-gift-duration", "giftDuration");
    this.bindDanmakuNumberField("widget-dm-font-size", "fontSize");
    this.bindDanmakuNumberField("widget-dm-opacity", "backgroundOpacity");
    this.bindDanmakuNumberField("widget-dm-toast-opacity", "toastOpacity");
    this.bindDanmakuNumberField("widget-dm-scale", "scale");
    this.bindDanmakuNumberField("widget-dm-margin-x", "marginX");
    this.bindDanmakuNumberField("widget-dm-margin-y", "marginY");

    const anchor = document.getElementById("widget-dm-anchor");
    if (anchor) {
      anchor.addEventListener("change", () => {
        const normalized = this.applyDanmakuPatch({ anchor: anchor.value });
        anchor.value = normalized.anchor;
        this.commit();
      });
    }

    const demoButton = document.getElementById("btn-widget-dm-demo");
    if (demoButton) {
      demoButton.addEventListener("click", () => {
        const frames = document.querySelectorAll(
          "#preview-frame, #preview-frame-large",
        );
        frames.forEach((frame) => {
          if (frame.contentWindow) {
            frame.contentWindow.postMessage(
              { type: "obs-danmaku-demo" },
              window.location.origin,
            );
          }
        });
      });
    }
  }

  syncClearHistoryButton() {
    const button = document.getElementById("btn-widget-dm-clear-history");
    if (!button) return;
    const enabled =
      this.getDanmaku().persistHistory === true && !this.dmClearingHistory;
    button.disabled = !enabled;
    button.setAttribute("aria-disabled", String(!enabled));
  }

  async clearDanmakuHistory(anchor) {
    if (this.dmClearingHistory) return;
    if (!this.getDanmaku().persistHistory) return;
    const api = this.configManager.apiService;
    if (!api) return;
    const notificationManager = this.configManager.notificationManager;
    const themeColor = this.configManager.getUiAccentColor();

    const confirmed = await DialogManager.showConfirmDialog({
      anchor: anchor || null,
      title: "清除弹幕记录",
      message: "确定要清除当前配置档案与房间的弹幕持久化记录吗？",
      detail:
        "此操作无法撤销。当前画面中的弹幕会继续保留，但刷新后不再恢复已清除的记录。",
      confirmText: "清除记录",
      cancelText: "取消",
      danger: true,
      themeColor: themeColor,
    });
    if (!confirmed) return;

    this.dmClearingHistory = true;
    this.syncClearHistoryButton();
    try {
      const saved = await this.configManager.flushPendingSave();
      if (!saved) {
        if (
          notificationManager &&
          this.configManager.lastFlushReason !== "cancelled"
        ) {
          notificationManager.showSaveNotification(
            false,
            "当前配置保存失败，已取消清除",
            themeColor,
          );
        }
        return;
      }
      await api.clearDanmakuHistory();
      if (notificationManager) {
        notificationManager.showSaveNotification(
          true,
          "弹幕记录已清除",
          themeColor,
        );
      }
    } catch (error) {
      if (notificationManager) {
        notificationManager.showSaveNotification(
          false,
          "弹幕记录清除失败: " + error.message,
          themeColor,
        );
      }
    } finally {
      this.dmClearingHistory = false;
      this.syncClearHistoryButton();
    }
  }

  bindDanmakuNumberField(inputId, field) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener("change", () => {
      const normalized = this.applyDanmakuPatch({
        [field]: input.value,
      });
      input.value = String(normalized[field]);
      this.commit();
    });
  }

  initDanmakuStatus() {
    const runtime = document.getElementById("widget-dm-runtime");
    if (!runtime) return;

    const recheck = document.getElementById("btn-widget-dm-recheck");
    if (recheck) {
      recheck.addEventListener("click", () => this.recheckDanmaku());
    }

    this.refreshDanmakuStatus();
    if (!this.dmStatusTimer) {
      this.dmStatusTimer = setInterval(() => {
        if (document.hidden) return;
        this.refreshDanmakuStatus();
      }, 3000);
    }
  }

  async refreshDanmakuStatus() {
    if (!this.configManager.apiService) return null;
    const requestId = ++this.dmStatusRequestId;
    try {
      const status = await this.configManager.apiService.getDanmakuStatus();
      if (requestId !== this.dmStatusRequestId) return null;
      this.renderDanmakuStatus(status);
      return status;
    } catch (error) {
      if (requestId === this.dmStatusRequestId) {
        this.renderDanmakuStatus({
          state: "error",
          message: "无法读取弹幕数据源状态，请确认配置服务正在运行。",
        });
      }
      return null;
    }
  }

  async recheckDanmaku() {
    const api = this.configManager.apiService;
    if (!api || this.dmRechecking) return;
    const button = document.getElementById("btn-widget-dm-recheck");
    const originalText = button ? button.textContent : "";
    this.dmRechecking = true;
    if (button) {
      button.disabled = true;
      button.textContent = "连接中…";
    }
    const requestId = ++this.dmStatusRequestId;
    try {
      const status = await api.recheckDanmaku();
      if (requestId === this.dmStatusRequestId) {
        this.renderDanmakuStatus(status);
      }
    } catch (error) {
      if (requestId === this.dmStatusRequestId) {
        this.renderDanmakuStatus({
          state: "error",
          message: "重新连接失败，请确认配置服务正在运行。",
        });
      }
    } finally {
      this.dmRechecking = false;
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  }

  renderDanmakuStatus(status) {
    const runtime = document.getElementById("widget-dm-runtime");
    if (!runtime) return;
    const startHeight = runtime.hidden
      ? 0
      : runtime.getBoundingClientRect().height;
    try {
      this.applyDanmakuStatus(runtime, status);
    } finally {
      animateRuntimeHeight(runtime, startHeight);
    }
  }

  applyDanmakuStatus(runtime, status) {
    const data = status && typeof status === "object" ? status : {};
    const icon = document.getElementById("widget-dm-runtime-icon");
    const text = document.getElementById("widget-dm-runtime-text");
    const detail = document.getElementById("widget-dm-runtime-detail");
    const guide = document.getElementById("widget-dm-runtime-guide");
    const desc = document.getElementById("widget-dm-runtime-desc");
    const retry = document.getElementById("btn-widget-dm-recheck");
    const download = document.getElementById("widget-dm-download-link");
    const state = data.state || "disabled";
    const platform = this.configManager.platform || this.oopzPlatform || "";
    const nonWindows = !!platform && platform !== "win32";
    const retryGuide = nonWindows
      ? "请确认本机 blivechat 已启动（macOS / Linux 可通过源码或 Docker 运行），且服务地址与端口一致。"
      : "请确认本机 blivechat 已启动，且服务地址与端口一致。";
    const needsConfigGuide = nonWindows
      ? "本功能通过本机 blivechat 获取弹幕，服务默认监听 12450 端口；macOS / Linux 可通过源码或 Docker 运行。"
      : "本功能通过本机 blivechat 获取弹幕，需要先下载并运行它；服务默认监听 12450 端口。";
    if (download) {
      download.textContent = nonWindows ? "下载 Windows 版" : "下载 blivechat";
    }

    const apply = (tone, glyph, heading, detailText, guideText, showRetry) => {
      runtime.classList.remove("is-warning", "is-info");
      if (tone) runtime.classList.add(tone);
      if (icon) icon.textContent = glyph;
      if (text) text.textContent = heading;
      if (detail) {
        detail.textContent = detailText || "";
        detail.hidden = !detailText;
      }
      if (guide) guide.hidden = !guideText;
      if (desc) desc.textContent = guideText || "";
      if (retry) retry.hidden = !showRetry;
      runtime.hidden = false;
    };

    if (state === "connected") {
      const room = data.roomId ? `房间 ${data.roomId}` : "已连接";
      apply(
        null,
        "\uE73E",
        "已连接 blivechat",
        `${room}${data.url ? ` · ${data.url}` : ""}`,
        "",
        false,
      );
      return;
    }

    if (state === "connecting") {
      apply(
        "is-info",
        "\uE895",
        "正在连接 blivechat",
        data.message || "",
        "",
        false,
      );
      return;
    }

    if (state === "reconnecting") {
      const retrySeconds = data.retryInMs
        ? Math.max(1, Math.round(Number(data.retryInMs) / 1000))
        : 0;
      const retryHint = retrySeconds ? ` · ${retrySeconds} 秒后自动重试` : "";
      apply(
        "is-warning",
        "\uE7BA",
        "连接中断，正在重试",
        `${data.message || ""}${retryHint}`,
        retryGuide,
        true,
      );
      return;
    }

    if (state === "error") {
      apply(
        "is-warning",
        "\uE7BA",
        "无法连接 blivechat",
        data.message || "请检查 blivechat 服务与房间号。",
        retryGuide,
        true,
      );
      return;
    }

    if (state === "invalid-config") {
      apply(
        "is-warning",
        "\uE7BA",
        "数据源配置有误",
        data.message || "请检查服务地址与房间号。",
        "",
        false,
      );
      return;
    }

    if (state === "needs-config") {
      apply(
        "is-info",
        "\uE946",
        "等待填写直播间房间号",
        "填写房间号后会自动连接本机 blivechat。",
        needsConfigGuide,
        false,
      );
      return;
    }

    apply(
      "is-info",
      "\uE946",
      "未启用",
      "启用并填写直播间房间号后才会连接弹幕服务。",
      "",
      false,
    );
  }

  /* ---------------- Oopz 语音 ---------------- */

  applyOopzPlatform(platform, supported) {
    const nextPlatform =
      typeof platform === "string" && platform ? platform : this.oopzPlatform;
    const nextSupported =
      typeof supported === "boolean"
        ? supported
        : WidgetUtils.isOopzSupportedPlatform(nextPlatform);
    const changed =
      nextPlatform !== this.oopzPlatform ||
      nextSupported !== this.oopzSupported;
    this.oopzPlatform = nextPlatform;
    this.oopzSupported = nextSupported;
    if (nextPlatform) {
      this.oopzPlatformResolved = true;
      this.configManager.platform = nextPlatform;
    }
    if (changed) {
      this.applyOopzPlatformSupport();
      this.renderStatusCards();
      this.renderOverlapNotices();
      if (
        this.configManager.previewPanel &&
        typeof this.configManager.previewPanel.refreshSummary === "function"
      ) {
        this.configManager.previewPanel.refreshSummary();
      }
    }
    return changed;
  }

  applyOopzPlatformSupport() {
    const supported = this.isOopzSupported();
    const page = document.getElementById("page-widget-voice");
    if (page) {
      page.classList.toggle("is-platform-disabled", !supported);
    }
    const notice = document.getElementById("oopz-platform-notice");
    if (notice) {
      if (supported) {
        notice.hidden = true;
        notice.textContent = "";
      } else {
        const platformLabel = WidgetUtils.getPlatformDisplayName(
          this.oopzPlatform,
        );
        notice.textContent =
          `当前系统（${platformLabel}）不支持 Oopz 语音面板。Oopz 客户端仅支持 Windows，语音面板与语音闭麦联动已在此平台强制禁用。`;
        notice.hidden = false;
      }
    }

    if (page) {
      page
        .querySelectorAll("button, input, select, textarea")
        .forEach((control) => {
          if (control.classList.contains("config-group-title")) return;
          if (!supported) {
            if (control.dataset.oopzPlatformDisabled !== "1") {
              control.dataset.oopzPrevDisabled = control.disabled ? "1" : "0";
              control.dataset.oopzPlatformDisabled = "1";
            }
            control.disabled = true;
            control.setAttribute("aria-disabled", "true");
            this.syncEnhancedControlDisabled(control);
          } else if (control.dataset.oopzPlatformDisabled === "1") {
            const wasDisabled = control.dataset.oopzPrevDisabled === "1";
            delete control.dataset.oopzPlatformDisabled;
            delete control.dataset.oopzPrevDisabled;
            control.disabled = wasDisabled;
            if (!wasDisabled) control.removeAttribute("aria-disabled");
            this.syncEnhancedControlDisabled(control);
          }
        });
    }

    const toggle = document.getElementById("toggle-widget-oopz");
    if (toggle) {
      this.setToggle(
        "toggle-widget-oopz",
        supported && !!this.widgets.oopz.enabled,
      );
      toggle.disabled = !supported;
      if (supported) {
        toggle.removeAttribute("aria-disabled");
      } else {
        toggle.setAttribute("aria-disabled", "true");
      }
    }

    const linkToggle = document.getElementById("toggle-oopz-mute-link");
    if (linkToggle) {
      this.setToggle(
        "toggle-oopz-mute-link",
        supported &&
          !!(this.widgets.statusCards && this.widgets.statusCards.oopzMuteLink),
      );
      linkToggle.disabled = !supported;
      if (supported) {
        linkToggle.removeAttribute("aria-disabled");
      } else {
        linkToggle.setAttribute("aria-disabled", "true");
      }
    }
    const muteIconButton = document.getElementById("btn-oopz-mute-icon");
    if (muteIconButton) {
      muteIconButton.disabled = !supported;
      if (supported) {
        muteIconButton.removeAttribute("aria-disabled");
      } else {
        muteIconButton.setAttribute("aria-disabled", "true");
      }
    }
    const muteText = document.getElementById("widget-oopz-mute-text");
    if (muteText) {
      muteText.disabled = !supported;
      if (supported) {
        muteText.removeAttribute("aria-disabled");
      } else {
        muteText.setAttribute("aria-disabled", "true");
      }
    }

    this.syncOopzIdleControls();
    this.renderOopzMemberPicker();
  }

  applyOopzPatch(patch) {
    if (!this.isOopzSupported()) return this.widgets.oopz;
    const normalized = WidgetUtils.normalizeOopzWidget({
      ...this.widgets.oopz,
      ...patch,
    });
    this.widgets.oopz = normalized;
    return normalized;
  }

  bindOopzNumberField(inputId, field) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener("change", () => {
      if (!this.isOopzSupported()) return;
      const normalized = this.applyOopzPatch({ [field]: input.value });
      input.value = String(normalized[field]);
      this.syncOopzIdleControls();
      this.commit();
    });
  }

  syncOopzIdleControls() {
    const oopz = this.widgets.oopz;
    const supported = this.isOopzSupported();
    const hideMode = oopz.inactiveMode === "hide";
    const idleToggle = document.getElementById("toggle-widget-oopz-idle-hide");
    const timeout = document.getElementById("widget-oopz-idle-timeout");
    if (idleToggle) {
      idleToggle.disabled = !supported || hideMode;
    }
    if (timeout) {
      timeout.disabled = !supported || hideMode || !oopz.idleHide;
      this.syncEnhancedControlDisabled(timeout);
    }
  }

  syncOopzMuteLinkControls() {
    const status = this.widgets.statusCards;
    const glyph = document.getElementById("oopz-mute-icon-glyph");
    if (glyph) {
      glyph.textContent = String.fromCodePoint(
        parseInt(
          WidgetUtils.getStatusCardIconCode(status.oopzMuteLinkIcon),
          16,
        ),
      );
    }
    const text = document.getElementById("widget-oopz-mute-text");
    if (text && document.activeElement !== text) {
      text.value = status.oopzMuteLinkText || "";
    }
  }

  bindOopzControls() {
    const oopz = () => this.widgets.oopz;
    const status = () => this.widgets.statusCards;

    const toggle = document.getElementById("toggle-widget-oopz");
    if (toggle) {
      toggle.addEventListener("click", (event) => {
        event.preventDefault();
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({ enabled: !oopz().enabled });
        this.setToggle("toggle-widget-oopz", normalized.enabled);
        this.commit();
        if (normalized.enabled) this.refreshOopzStatus();
        this.syncOopzIdleControls();
        this.renderOopzMemberPicker();
      });
    }

    const avatarToggle = document.getElementById("toggle-widget-oopz-avatar");
    if (avatarToggle) {
      avatarToggle.addEventListener("click", (event) => {
        event.preventDefault();
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({
          showAvatar: !oopz().showAvatar,
        });
        this.setToggle("toggle-widget-oopz-avatar", normalized.showAvatar);
        this.commit();
      });
    }

    const nameMode = document.getElementById("widget-oopz-name-mode");
    if (nameMode) {
      nameMode.addEventListener("change", () => {
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({
          nameMode: nameMode.value,
        });
        nameMode.value = normalized.nameMode;
        this.commit();
      });
    }

    const inactiveMode = document.getElementById(
      "widget-oopz-inactive-mode",
    );
    if (inactiveMode) {
      inactiveMode.addEventListener("change", () => {
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({
          inactiveMode: inactiveMode.value,
        });
        inactiveMode.value = normalized.inactiveMode;
        this.syncOopzIdleControls();
        this.commit();
      });
    }

    const idleToggle = document.getElementById("toggle-widget-oopz-idle-hide");
    if (idleToggle) {
      idleToggle.addEventListener("click", (event) => {
        event.preventDefault();
        if (!this.isOopzSupported()) return;
        if (oopz().inactiveMode === "hide") return;
        const normalized = this.applyOopzPatch({
          idleHide: !oopz().idleHide,
        });
        this.setToggle("toggle-widget-oopz-idle-hide", normalized.idleHide);
        this.syncOopzIdleControls();
        this.commit();
      });
    }

    const toastJoin = document.getElementById("toggle-widget-oopz-toast-join");
    if (toastJoin) {
      toastJoin.addEventListener("click", (event) => {
        event.preventDefault();
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({
          joinToastEnabled: !oopz().joinToastEnabled,
        });
        this.setToggle(
          "toggle-widget-oopz-toast-join",
          normalized.joinToastEnabled,
        );
        this.commit();
      });
    }

    const toastLeave = document.getElementById(
      "toggle-widget-oopz-toast-leave",
    );
    if (toastLeave) {
      toastLeave.addEventListener("click", (event) => {
        event.preventDefault();
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({
          leaveToastEnabled: !oopz().leaveToastEnabled,
        });
        this.setToggle(
          "toggle-widget-oopz-toast-leave",
          normalized.leaveToastEnabled,
        );
        this.commit();
      });
    }

    const toastAnchor = document.getElementById("widget-oopz-toast-anchor");
    if (toastAnchor) {
      toastAnchor.addEventListener("change", () => {
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({
          toastAnchor: toastAnchor.value,
        });
        toastAnchor.value = normalized.toastAnchor;
        this.commit();
      });
    }

    const panelAnchor = document.getElementById("widget-oopz-anchor");
    if (panelAnchor) {
      panelAnchor.addEventListener("change", () => {
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({
          anchor: panelAnchor.value,
        });
        panelAnchor.value = normalized.anchor;
        this.commit();
      });
    }

    const selfName = document.getElementById("widget-oopz-self-name");
    if (selfName) {
      selfName.addEventListener("input", () => {
        if (!this.isOopzSupported()) return;
        oopz().selfName = selfName.value.slice(0, 80);
        this.commit();
        this.renderOopzMemberPicker();
      });
      selfName.addEventListener("blur", () => {
        if (!this.isOopzSupported()) return;
        const normalized = this.applyOopzPatch({ selfName: selfName.value });
        selfName.value = normalized.selfName;
        this.commit();
        this.renderOopzMemberPicker();
      });
    }

    this.bindOopzNumberField("widget-oopz-idle-timeout", "idleTimeout");
    this.bindOopzNumberField("widget-oopz-toast-duration", "toastDuration");
    this.bindOopzNumberField("widget-oopz-toast-max", "toastMaxVisible");
    this.bindOopzNumberField("widget-oopz-toast-opacity", "toastOpacity");
    this.bindOopzNumberField("widget-oopz-opacity", "backgroundOpacity");
    this.bindOopzNumberField("widget-oopz-scale", "scale");
    this.bindOopzNumberField("widget-oopz-margin-x", "marginX");
    this.bindOopzNumberField("widget-oopz-margin-y", "marginY");

    const linkToggle = document.getElementById("toggle-oopz-mute-link");
    if (linkToggle) {
      linkToggle.addEventListener("click", (event) => {
        event.preventDefault();
        if (!this.isOopzSupported()) return;
        const next = !status().oopzMuteLink;
        this.widgets.statusCards = WidgetUtils.normalizeStatusCardsWidget({
          ...status(),
          oopzMuteLink: next,
        });
        this.setToggle("toggle-oopz-mute-link", next);
        this.syncOopzMuteLinkControls();
        this.commit();
        this.renderStatusCards();
        this.refreshOopzStatus();
      });
    }

    const muteIconButton = document.getElementById("btn-oopz-mute-icon");
    if (muteIconButton) {
      muteIconButton.addEventListener("click", (event) => {
        event.stopPropagation();
        if (!this.isOopzSupported()) return;
        const iconPicker = this.configManager.iconPicker;
        if (!iconPicker || typeof iconPicker.openIconPicker !== "function") {
          return;
        }
        iconPicker.openIconPicker(muteIconButton, {
          selectedCode: WidgetUtils.getStatusCardIconCode(
            status().oopzMuteLinkIcon,
          ),
          onSelect: (entity) => {
            const nextIcon = WidgetUtils.normalizeStatusCardIcon(
              entity,
              status().oopzMuteLinkIcon,
            );
            this.widgets.statusCards = WidgetUtils.normalizeStatusCardsWidget({
              ...status(),
              oopzMuteLinkIcon: nextIcon,
            });
            this.syncOopzMuteLinkControls();
            this.commit();
            this.renderStatusCards();
          },
        });
      });
    }

    const muteText = document.getElementById("widget-oopz-mute-text");
    if (muteText) {
      muteText.addEventListener("input", () => {
        if (!this.isOopzSupported()) return;
        this.widgets.statusCards = WidgetUtils.normalizeStatusCardsWidget({
          ...status(),
          oopzMuteLinkText: muteText.value.slice(
            0,
            WidgetUtils.STATUS_CARD_TEXT_MAX_LENGTH,
          ),
        });
        this.commit();
        this.renderStatusCards();
      });
      muteText.addEventListener("blur", () => {
        if (!this.isOopzSupported()) return;
        const trimmed = muteText.value.trim();
        if (trimmed !== muteText.value) {
          muteText.value = trimmed;
        }
        this.widgets.statusCards = WidgetUtils.normalizeStatusCardsWidget({
          ...status(),
          oopzMuteLinkText: trimmed,
        });
        this.syncOopzMuteLinkControls();
        this.commit();
        this.renderStatusCards();
      });
    }
  }

  renderOopzMemberPicker() {
    const picker = document.getElementById("oopz-member-picker");
    if (!picker) return;
    picker.innerHTML = "";
    if (!this.isOopzSupported()) {
      const unsupported = document.createElement("div");
      unsupported.className = "widget-list-empty";
      unsupported.textContent = "当前平台不支持";
      picker.appendChild(unsupported);
      return;
    }
    const state = this.oopzState || null;
    const members =
      state && state.connected && state.voice && Array.isArray(state.members)
        ? state.members
        : [];
    if (members.length === 0) {
      const empty = document.createElement("div");
      empty.className = "widget-list-empty";
      empty.textContent = state && state.connected
        ? "当前未加入语音频道"
        : "尚未读取到频道成员";
      picker.appendChild(empty);
      return;
    }
    const counts = {};
    members.forEach((member) => {
      counts[member.name] = (counts[member.name] || 0) + 1;
    });
    const selfName = String(this.widgets.oopz.selfName || "").trim();
    members.forEach((member) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className =
        "profile-action-btn w10-button w10-button--standard w10-button--medium w10-button--motion" +
        (member.name === selfName ? " is-selected" : "");
      let label = member.name;
      if (counts[member.name] > 1) label += "（同名）";
      if (member.muted) label += " · 闭麦";
      button.textContent = label;
      button.addEventListener("click", () => {
        const normalized = this.applyOopzPatch({ selfName: member.name });
        const input = document.getElementById("widget-oopz-self-name");
        if (input) input.value = normalized.selfName;
        this.commit();
        this.renderOopzMemberPicker();
      });
      picker.appendChild(button);
    });
  }

  initOopzStatus() {
    const runtime = document.getElementById("widget-oopz-runtime");
    if (!runtime) return;
    const recheck = document.getElementById("btn-widget-oopz-recheck");
    if (recheck) {
      recheck.addEventListener("click", () => this.recheckOopz());
    }
    this.refreshOopzStatus();
    if (!this.oopzStatusTimer) {
      this.oopzStatusTimer = setInterval(() => {
        if (document.hidden) return;
        if (this.oopzPlatformResolved && !this.isOopzSupported()) return;
        this.refreshOopzStatus();
      }, 3000);
    }
  }

  async refreshOopzStatus() {
    if (!this.configManager.apiService) return null;
    const requestId = ++this.oopzStatusRequestId;
    try {
      const status = await this.configManager.apiService.getOopzState();
      if (requestId !== this.oopzStatusRequestId) return null;
      this.oopzState = status;
      this.applyOopzPlatform(status.platform, status.supported);
      this.renderOopzStatus(status);
      this.renderOopzMemberPicker();
      return status;
    } catch (error) {
      if (requestId === this.oopzStatusRequestId) {
        this.oopzState = {
          source: "oopz-local",
          state: "error",
          connected: false,
          voice: false,
          members: [],
          lastError: "无法读取 Oopz 状态，请确认配置服务正在运行。",
          updatedAt: Date.now(),
        };
        this.renderOopzStatus(this.oopzState);
        this.renderOopzMemberPicker();
      }
      return null;
    }
  }

  async recheckOopz() {
    const api = this.configManager.apiService;
    const button = document.getElementById("btn-widget-oopz-recheck");
    if (!api || this.oopzRechecking || !this.isOopzSupported()) return;
    const originalText = button ? button.textContent : "";
    this.oopzRechecking = true;
    if (button) {
      button.disabled = true;
      button.textContent = "连接中…";
    }
    const requestId = ++this.oopzStatusRequestId;
    try {
      const status = await api.recheckOopz();
      if (requestId === this.oopzStatusRequestId) {
        this.oopzState = status;
        this.applyOopzPlatform(status.platform, status.supported);
        this.renderOopzStatus(status);
        this.renderOopzMemberPicker();
      }
    } catch (error) {
      if (requestId === this.oopzStatusRequestId) {
        this.oopzState = {
          source: "oopz-local",
          state: "error",
          connected: false,
          voice: false,
          members: [],
          lastError: "重新连接失败，请确认配置服务正在运行。",
          updatedAt: Date.now(),
        };
        this.renderOopzStatus(this.oopzState);
        this.renderOopzMemberPicker();
      }
    } finally {
      this.oopzRechecking = false;
      if (button) {
        button.disabled = !this.isOopzSupported();
        button.textContent = originalText;
      }
    }
  }

  renderOopzStatus(status) {
    const runtime = document.getElementById("widget-oopz-runtime");
    if (!runtime) return;
    const startHeight = runtime.hidden
      ? 0
      : runtime.getBoundingClientRect().height;
    try {
      this.applyOopzStatus(runtime, status);
    } finally {
      animateRuntimeHeight(runtime, startHeight);
    }
  }

  applyOopzStatus(runtime, status) {
    const data = status && typeof status === "object" ? status : {};
    const state = data.state || "stopped";
    const connected = data.connected === true || state === "connected";
    const voice = connected && data.voice === true;
    const members =
      voice && Array.isArray(data.members) ? data.members : [];
    const supported = this.isOopzSupported() && data.supported !== false;
    const enabled = !!(this.widgets.oopz && this.widgets.oopz.enabled);
    const linked = !!(
      this.widgets.statusCards && this.widgets.statusCards.oopzMuteLink
    );
    const shouldShow = !supported || enabled || linked;
    const icon = document.getElementById("widget-oopz-runtime-icon");
    const text = document.getElementById("widget-oopz-runtime-text");
    const detail = document.getElementById("widget-oopz-runtime-detail");
    const retry = document.getElementById("btn-widget-oopz-recheck");
    const guide = document.getElementById("widget-oopz-runtime-guide");
    const desc = document.getElementById("widget-oopz-runtime-desc");

    const setStatus = (className, glyph, heading, detailText) => {
      runtime.classList.remove("is-ok", "is-warning", "is-info");
      if (className) runtime.classList.add(className);
      if (icon) icon.textContent = glyph;
      if (text) text.textContent = heading;
      if (detail) {
        detail.textContent = detailText || "";
        detail.hidden = !detailText;
      }
    };

    runtime.hidden = !shouldShow;
    if (!shouldShow) return;

    if (!supported) {
      const platformLabel = WidgetUtils.getPlatformDisplayName(
        this.oopzPlatform,
      );
      setStatus(
        "is-info",
        "\uE946",
        "当前平台不支持语音面板",
        `Oopz 仅支持 Windows；当前系统：${platformLabel}。`,
      );
      if (guide) guide.hidden = true;
      if (retry) retry.hidden = true;
      return;
    }

    if (connected && voice) {
      const names = members
        .slice(0, 6)
        .map((member) => member.name + (member.muted ? "（闭麦）" : ""))
        .join("、");
      setStatus(
        "is-ok",
        "\uE73E",
        `已连接 Oopz · 语音频道 ${members.length} 人`,
        names
          ? `当前成员：${names}${members.length > 6 ? " 等" : ""}`
          : "当前语音频道暂无成员",
      );
      if (guide) guide.hidden = true;
      if (retry) retry.hidden = true;
      return;
    }

    if (connected) {
      setStatus(
        "is-info",
        "\uE946",
        "已连接 Oopz，等待语音频道数据",
        "需开启“屏幕覆盖”并加入语音频道。",
      );
      if (guide) guide.hidden = false;
      if (desc) {
        desc.textContent =
          "需在 Oopz 中开启“屏幕覆盖”并加入语音频道，才会读取当前频道成员。";
      }
      if (retry) retry.hidden = true;
      return;
    }

    if (state === "connecting" || state === "stopped") {
      setStatus(
        "is-info",
        "\uE895",
        "正在连接 Oopz",
        "正在检测本机 127.0.0.1:10274 浮层通道。",
      );
      if (guide) guide.hidden = true;
      if (retry) retry.hidden = true;
      return;
    }

    setStatus(
      "is-warning",
      "\uE7BA",
      "未检测到 Oopz 本地通道",
      data.lastError || "请确认 Windows 版 Oopz 客户端正在运行。",
    );
    if (guide) guide.hidden = false;
    if (desc) {
      desc.textContent =
        "需运行 Windows 版 Oopz、开启“屏幕覆盖”并加入语音频道。";
    }
    if (retry) retry.hidden = false;
  }

  /* ---------------- 同步 ---------------- */

  syncFromConfig() {
    const widgets = WidgetUtils.normalizeWidgets(this.configManager.config.widgets);
    this.configManager.config.widgets = widgets;
    const todo = widgets.todo;
    const np = widgets.nowPlaying;
    const get = (id) => document.getElementById(id);
    const setValue = (id, value) => {
      const element = get(id);
      if (element) element.value = value;
    };

    this.setToggle("toggle-widget-todo", todo.enabled);
    setValue("widget-todo-title", todo.title || "");
    setValue("widget-todo-show-completed", todo.showCompleted);
    this.setToggle("toggle-widget-todo-progress", todo.showProgress);
    this.setToggle("toggle-widget-todo-bottom", todo.completedToBottom);
    this.setCheckbox("checkbox-widget-todo-confetti", todo.confetti);
    setValue("widget-todo-max-visible", todo.maxVisible);
    setValue("widget-todo-page-duration", todo.pageDuration);
    setValue("widget-todo-anchor", todo.anchor);
    setValue("widget-todo-scale", todo.scale);
    setValue("widget-todo-margin-x", todo.marginX);
    setValue("widget-todo-margin-y", todo.marginY);
    setValue("widget-todo-opacity", todo.backgroundOpacity);
    this.renderTodoItems();

    const statusCards = widgets.statusCards;
    setValue("widget-status-opacity", statusCards.backgroundOpacity);
    setValue("widget-status-anchor", statusCards.anchor);
    setValue("widget-status-scale", statusCards.scale);
    setValue("widget-status-margin-x", statusCards.marginX);
    setValue("widget-status-margin-y", statusCards.marginY);
    const oopzSupported = this.isOopzSupported();
    this.setToggle(
      "toggle-oopz-mute-link",
      oopzSupported && statusCards.oopzMuteLink,
    );
    this.syncOopzMuteLinkControls();
    this.renderStatusCards();

    const oopz = widgets.oopz;
    this.setToggle("toggle-widget-oopz", oopzSupported && oopz.enabled);
    setValue("widget-oopz-provider", oopz.provider);
    setValue("widget-oopz-self-name", oopz.selfName || "");
    this.setToggle("toggle-widget-oopz-avatar", oopz.showAvatar);
    setValue("widget-oopz-name-mode", oopz.nameMode);
    setValue("widget-oopz-inactive-mode", oopz.inactiveMode);
    this.setToggle("toggle-widget-oopz-idle-hide", oopz.idleHide);
    setValue("widget-oopz-idle-timeout", oopz.idleTimeout);
    this.setToggle("toggle-widget-oopz-toast-join", oopz.joinToastEnabled);
    this.setToggle("toggle-widget-oopz-toast-leave", oopz.leaveToastEnabled);
    setValue("widget-oopz-toast-anchor", oopz.toastAnchor);
    setValue("widget-oopz-toast-duration", oopz.toastDuration);
    setValue("widget-oopz-toast-max", oopz.toastMaxVisible);
    setValue("widget-oopz-toast-opacity", oopz.toastOpacity);
    setValue("widget-oopz-opacity", oopz.backgroundOpacity);
    setValue("widget-oopz-anchor", oopz.anchor);
    setValue("widget-oopz-scale", oopz.scale);
    setValue("widget-oopz-margin-x", oopz.marginX);
    setValue("widget-oopz-margin-y", oopz.marginY);
    this.syncOopzIdleControls();
    this.renderOopzMemberPicker();

    this.setToggle("toggle-widget-now-playing", np.enabled);
    setValue("widget-np-mode", np.mode);
    setValue("widget-np-scroll-preset", np.scrollPreset);
    setValue("widget-np-expanded-scroll-preset", np.expandedScrollPreset);
    setValue("widget-np-duration", np.popupDuration);
    setValue("widget-np-flyout-direction", np.flyoutDirection);
    setValue("widget-np-flyout-trigger", np.flyoutPlaybackTrigger);
    this.setToggle("toggle-widget-np-pause-hide", np.pauseAutoHide);
    setValue("widget-np-pause-delay", np.pauseHideDelay);
    this.setToggle("toggle-widget-np-controls", np.showControls);
    setValue("widget-np-anchor", np.anchor);
    setValue("widget-np-scale", np.scale);
    setValue("widget-np-margin-x", np.marginX);
    setValue("widget-np-margin-y", np.marginY);
    setValue("widget-np-opacity", np.backgroundOpacity);
    setValue("widget-np-expanded-opacity", np.expandedBackgroundOpacity);
    this.syncNowPlayingMode();

    const danmaku = widgets.danmaku;
    this.setToggle("toggle-widget-danmaku", danmaku.enabled);
    setValue("widget-dm-provider", danmaku.provider);
    setValue("widget-dm-url", danmaku.blivechatUrl);
    setValue("widget-dm-room", danmaku.roomId);
    this.setToggle("toggle-widget-dm-show-gifts", danmaku.showGifts);
    this.setToggle("toggle-widget-dm-merge-gifts", danmaku.mergeGifts);
    this.setToggle("toggle-widget-dm-show-guards", danmaku.showGuards);
    this.setToggle("toggle-widget-dm-show-avatar", danmaku.showAvatar);
    this.setToggle("toggle-widget-dm-hide-username", danmaku.hideUsername);
    this.setToggle(
      "toggle-widget-dm-persist-history",
      danmaku.persistHistory,
    );
    setValue("widget-dm-max-visible", danmaku.maxVisible);
    setValue("widget-dm-chat-duration", danmaku.chatDuration);
    setValue("widget-dm-guard-duration", danmaku.guardDuration);
    setValue("widget-dm-gift-duration", danmaku.giftDuration);
    setValue("widget-dm-font-size", danmaku.fontSize);
    setValue("widget-dm-opacity", danmaku.backgroundOpacity);
    setValue("widget-dm-toast-opacity", danmaku.toastOpacity);
    setValue("widget-dm-anchor", danmaku.anchor);
    setValue("widget-dm-scale", danmaku.scale);
    setValue("widget-dm-margin-x", danmaku.marginX);
    setValue("widget-dm-margin-y", danmaku.marginY);
    this.syncClearHistoryButton();
    this.syncWidgetGlobalControls(widgets);
    this.applyOopzPlatformSupport();
    this.renderOverlapNotices();
  }

  syncWidgetGlobalControls(widgets) {
    WIDGET_GLOBAL_CONTROLS.forEach(({ id, key }) => {
      const useGlobal = !!(widgets[id] && widgets[id].useGlobal === true);
      this.setToggle(`toggle-widget-${key}-use-global`, useGlobal);
      const toGlobal = document.getElementById(`btn-widget-${key}-to-global`);
      if (toGlobal) toGlobal.disabled = useGlobal;
      const fromGlobal = document.getElementById(
        `btn-widget-${key}-from-global`,
      );
      if (fromGlobal) fromGlobal.disabled = !useGlobal;
    });
  }
}
