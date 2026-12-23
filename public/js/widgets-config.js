/**
 * 配置页：小组件（Todolist / Now Playing）
 */
class WidgetsConfigUI {
  constructor(configManager) {
    this.configManager = configManager;
    this.draggingId = null;
    this.bound = false;
  }

  init() {
    if (this.bound) return;
    this.bound = true;
    this.bindTodoControls();
    this.bindNowPlayingControls();
    this.syncFromConfig();
  }

  get widgets() {
    if (!this.configManager.config.widgets) {
      this.configManager.config.widgets = WidgetUtils.createDefaultWidgets();
    }
    return this.configManager.config.widgets;
  }

  commit() {
    this.configManager.scheduleSaveConfig();
  }

  setToggle(toggleId, active) {
    const toggle = document.getElementById(toggleId);
    if (!toggle) return;
    toggle.classList.toggle("active", !!active);
    toggle.setAttribute("aria-pressed", String(!!active));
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
    if (addButton) {
      addButton.addEventListener("click", () => {
        const items = todo().items;
        items.push({
          id: WidgetUtils.createWidgetId("task"),
          text: "",
          done: false,
        });
        this.commit();
        this.renderTodoItems();
        const rows = document.querySelectorAll(
          "#widget-todo-items .widget-todo-row",
        );
        const lastRow = rows[rows.length - 1];
        const input = lastRow
          ? lastRow.querySelector(".widget-todo-text")
          : null;
        if (input) input.focus();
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
    container.innerHTML = "";

    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "widget-todo-empty";
      empty.textContent = "还没有计划条目，点击右上方“添加条目”。";
      container.appendChild(empty);
      return;
    }

    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "widget-todo-row";
      row.dataset.id = item.id;
      row.draggable = true;

      const handle = document.createElement("span");
      handle.className = "widget-todo-handle";
      handle.title = "拖动排序";
      handle.setAttribute("aria-hidden", "true");
      handle.innerHTML = "&#xE700;";

      const checkboxLabel = document.createElement("label");
      checkboxLabel.className =
        "w10-checkbox w10-checkbox--motion" +
        (item.done ? " w10-checkbox--checked" : "");
      checkboxLabel.title = item.done ? "标记为未完成" : "标记为已完成";
      const checkboxInput = document.createElement("input");
      checkboxInput.type = "checkbox";
      checkboxInput.className = "w10-checkbox__input";
      checkboxInput.checked = item.done;
      checkboxInput.setAttribute("aria-label", "标记任务完成状态");
      const checkboxBox = document.createElement("span");
      checkboxBox.className = "w10-checkbox__box";
      checkboxBox.setAttribute("aria-hidden", "true");
      checkboxLabel.appendChild(checkboxInput);
      checkboxLabel.appendChild(checkboxBox);

      checkboxInput.addEventListener("change", () => {
        item.done = checkboxInput.checked;
        checkboxLabel.classList.toggle("w10-checkbox--checked", item.done);
        checkboxLabel.title = item.done ? "标记为未完成" : "标记为已完成";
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

      const makeButton = (icon, label, disabled, handler) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "widget-icon-btn w10-button w10-button--subtle w10-button--medium w10-button--motion";
        button.title = label;
        button.setAttribute("aria-label", label);
        button.disabled = disabled;
        button.innerHTML = icon;
        button.addEventListener("click", handler);
        return button;
      };

      actions.appendChild(
        makeButton("&#xE74A;", "上移", index === 0, () => {
          this.moveTodoItem(index, index - 1);
        }),
      );
      actions.appendChild(
        makeButton("&#xE74B;", "下移", index === items.length - 1, () => {
          this.moveTodoItem(index, index + 1);
        }),
      );
      actions.appendChild(
        makeButton("&#xE74D;", "删除", false, () => {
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

    this.bindNowPlayingNumberField("widget-np-scale", "scale");
    this.bindNowPlayingNumberField("widget-np-margin-x", "marginX");
    this.bindNowPlayingNumberField("widget-np-margin-y", "marginY");
    this.bindNowPlayingNumberField(
      "widget-np-opacity",
      "backgroundOpacity",
    );

    const anchor = document.getElementById("widget-np-anchor");
    if (anchor) {
      anchor.addEventListener("change", () => {
        const normalized = WidgetUtils.normalizeNowPlayingWidget({
          ...np(),
          anchor: anchor.value,
        });
        this.widgets.nowPlaying = normalized;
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
    const mode = this.widgets.nowPlaying.mode;
    const durationSection = document.getElementById(
      "widget-np-duration-section",
    );
    const duration = document.getElementById("widget-np-duration");
    const isPopup = mode === "popup";
    if (durationSection) durationSection.hidden = !isPopup;
    if (duration) duration.disabled = !isPopup;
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
    setValue("widget-todo-max-visible", todo.maxVisible);
    setValue("widget-todo-page-duration", todo.pageDuration);
    setValue("widget-todo-anchor", todo.anchor);
    setValue("widget-todo-scale", todo.scale);
    setValue("widget-todo-margin-x", todo.marginX);
    setValue("widget-todo-margin-y", todo.marginY);
    setValue("widget-todo-opacity", todo.backgroundOpacity);
    this.renderTodoItems();

    this.setToggle("toggle-widget-now-playing", np.enabled);
    setValue("widget-np-mode", np.mode);
    setValue("widget-np-duration", np.popupDuration);
    setValue("widget-np-anchor", np.anchor);
    setValue("widget-np-scale", np.scale);
    setValue("widget-np-margin-x", np.marginX);
    setValue("widget-np-margin-y", np.marginY);
    setValue("widget-np-opacity", np.backgroundOpacity);
    this.syncNowPlayingMode();
  }
}
