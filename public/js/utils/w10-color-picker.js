/**
 * W10ColorPicker 增强：把 input[type=color].w10-color-picker__native 替换为
 * Windows10-UI 风格的自定义取色器（色块触发按钮 + 浮层取色面板）。
 *
 * 兼容设计：
 *   - 原生 <input type="color"> 保留在 DOM 中作为唯一数据源（隐藏），
 *     拦截 .value 的 setter，外部写值时同步自定义色块与浮层取色状态。
 *   - 组件内部选色时写回原生 input 并派发冒泡的 input / change 事件，
 *     event-binder.js 既有的实时预览与保存逻辑保持不变。
 *   - 浮层定位复用 w10-popup.js（视口内翻转 / 钳制 / 滚动重定位）。
 */
class W10ColorPicker {
  static PRESETS = [
    "#0078d7",
    "#006eca",
    "#005a9e",
    "#00b7c3",
    "#00cc6a",
    "#107c10",
    "#7a7574",
    "#767676",
    "#e81123",
    "#ff4343",
    "#ff8c00",
    "#ffb900",
    "#8e8cd8",
    "#b4009e",
    "#5c2d91",
    "#000000",
    "#404040",
    "#ffffff",
  ];

  constructor(nativeInput) {
    this.native = nativeInput;
    this.wrapper =
      nativeInput.closest(".color-picker-wrapper") ||
      nativeInput.parentElement;
    this.hex = this._normalizeHex(nativeInput.value) || "#000000";
    this.hsv = ColorUtils.hexToHsv(this.hex);
    this.open = false;
    this.originalHex = this.hex;
    this.format = "hex";
    const externalToggle =
      this.wrapper && this.wrapper.querySelector(".color-format-toggle");
    if (
      externalToggle &&
      ["hex", "rgb", "hsl"].includes(externalToggle.dataset.format)
    ) {
      this.format = externalToggle.dataset.format;
    }

    this.trigger = null;
    this.swatch = null;
    this.popup = null;
    this.area = null;
    this.areaThumb = null;
    this.hue = null;
    this.hueThumb = null;
    this.codeInput = null;
    this.formatRow = null;
    this.formatButtons = [];
    this.origPreview = null;
    this.currPreview = null;

    this._rafReveal = 0;
    this._cleanupViewport = null;
    this._dragging = null;
    this._suppressNativeSync = false;

    this._onDocPointerDown = (event) => {
      if (!this.open) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (this.popup && this.popup.contains(target)) return;
      if (this.trigger && this.trigger.contains(target)) return;
      this._commit();
    };
    this._onDocKeyDown = (event) => {
      if (this.open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this._cancel();
      }
    };

    this._enhance();
  }

  _readPresetsHidden() {
    try {
      const stored = window.localStorage.getItem(
        "obs.config.colorPickerPresetsHidden",
      );
      // 仅在用户主动展开过时显示，默认折叠
      return stored !== "0";
    } catch (error) {
      return true;
    }
  }

  _writePresetsHidden(hidden) {
    try {
      window.localStorage.setItem(
        "obs.config.colorPickerPresetsHidden",
        hidden ? "1" : "0",
      );
    } catch (error) {
      // ignore storage errors
    }
  }

  _normalizeHex(value) {
    if (typeof value !== "string") return null;
    let raw = value.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(raw)) {
      raw = raw
        .split("")
        .map((ch) => ch + ch)
        .join("");
    }
    if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
    return "#" + raw.toLowerCase();
  }

  _clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  _round1(value) {
    return Math.round(value * 10) / 10;
  }

  _enhance() {
    const native = this.native;
    const self = this;

    native.setAttribute("aria-hidden", "true");
    native.tabIndex = -1;

    const valueDescriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    );
    Object.defineProperty(native, "value", {
      configurable: true,
      enumerable: true,
      get() {
        return valueDescriptor.get.call(this);
      },
      set(value) {
        valueDescriptor.set.call(this, value);
        if (self._suppressNativeSync) return;
        self._handleNativeValueChange();
      },
    });

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "w10-color-picker__trigger";
    trigger.id = `${native.id}-trigger`;
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML =
      '<span class="w10-color-picker__swatch" aria-hidden="true"></span>';

    const swatch = trigger.querySelector(".w10-color-picker__swatch");
    this.wrapper.insertBefore(trigger, native.nextSibling);
    this.trigger = trigger;
    this.swatch = swatch;

    trigger.addEventListener("click", () => {
      if (this.open) {
        this._commit();
      } else {
        this.openPicker();
      }
    });
    trigger.addEventListener("keydown", (event) => {
      if (!this.open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        this.openPicker();
      }
    });

    this._updateTrigger();
  }

  _handleNativeValueChange() {
    const nextHex = this._normalizeHex(this.native.value) || "#000000";
    const changed = nextHex !== this.hex;
    this.hex = nextHex;
    if (changed) {
      const prevHue = this.hsv?.h ?? 0;
      const parsed = ColorUtils.hexToHsv(nextHex);
      if (parsed.s === 0) parsed.h = prevHue;
      this.hsv = parsed;
    }
    this._updateTrigger();
    if (this.open) {
      this._renderPopup({ updateHexInput: true });
    }
  }

  _updateTrigger() {
    if (!this.trigger || !this.swatch) return;
    this.swatch.style.backgroundColor = this.hex;
    this.trigger.setAttribute(
      "aria-label",
      `选择颜色，当前 ${this.hex.toUpperCase()}`,
    );
    this.trigger.title = `当前颜色 ${this.hex.toUpperCase()}`;
  }

  openPicker() {
    if (this.open) return;
    this.open = true;
    this.originalHex = this.hex;
    this._dragging = null;

    const popup = document.createElement("div");
    popup.id = `${this.native.id}-color-picker-popup`;
    popup.className =
      "w10-color-picker__popup w10-popup w10-flyout__surface w10-flyout__surface--acrylic";
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-label", "选择颜色");
    popup.tabIndex = -1;
    popup.style.position = "fixed";
    popup.style.top = "0px";
    popup.style.left = "0px";
    popup.style.visibility = "hidden";

    const body = document.createElement("div");
    body.className = "w10-popup__body w10-color-picker__body";

    // 饱和度 / 亮度选择区
    const area = document.createElement("div");
    area.className = "w10-color-picker__area";
    area.tabIndex = 0;
    area.setAttribute("role", "slider");
    area.setAttribute("aria-label", "饱和度与亮度");
    area.innerHTML =
      '<span class="w10-color-picker__area-thumb" aria-hidden="true"></span>';
    const areaThumb = area.querySelector(".w10-color-picker__area-thumb");

    // 色相滑块
    const hue = document.createElement("div");
    hue.className = "w10-color-picker__hue";
    hue.tabIndex = 0;
    hue.setAttribute("role", "slider");
    hue.setAttribute("aria-label", "色相");
    hue.setAttribute("aria-valuemin", "0");
    hue.setAttribute("aria-valuemax", "360");
    hue.innerHTML =
      '<span class="w10-color-picker__hue-thumb" aria-hidden="true"></span>';
    const hueThumb = hue.querySelector(".w10-color-picker__hue-thumb");

    // 颜色代码格式切换
    const formatRow = document.createElement("div");
    formatRow.className = "w10-color-picker__format";
    formatRow.setAttribute("role", "group");
    formatRow.setAttribute("aria-label", "颜色代码格式");
    const formatButtons = [
      { key: "hex", label: "HEX" },
      { key: "rgb", label: "RGB" },
      { key: "hsl", label: "HSL" },
    ].map(({ key, label }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "w10-button w10-button--standard w10-button--small w10-button--motion";
      btn.dataset.format = key;
      btn.textContent = label;
      btn.addEventListener("click", () => this._setFormat(key));
      formatRow.appendChild(btn);
      return btn;
    });

    // 预览 + 颜色代码输入
    const row = document.createElement("div");
    row.className = "w10-color-picker__row";

    const preview = document.createElement("div");
    preview.className = "w10-color-picker__preview";
    const origPreview = document.createElement("span");
    origPreview.className = "w10-color-picker__preview-orig";
    origPreview.title = "原始颜色";
    const currPreview = document.createElement("span");
    currPreview.className = "w10-color-picker__preview-curr";
    currPreview.title = "当前颜色";
    preview.appendChild(origPreview);
    preview.appendChild(currPreview);

    const codeInput = document.createElement("input");
    codeInput.type = "text";
    codeInput.className =
      "w10-input w10-input--medium w10-input--motion w10-color-picker__hex";
    codeInput.setAttribute("autocomplete", "off");
    codeInput.setAttribute("spellcheck", "false");

    row.appendChild(preview);
    row.appendChild(codeInput);

    // 预设色板（支持隐藏，状态记忆在本地）
    const presetsSection = document.createElement("div");
    presetsSection.className = "w10-color-picker__presets-section";

    const presetsHeader = document.createElement("div");
    presetsHeader.className = "w10-color-picker__presets-header";
    const presetsLabel = document.createElement("span");
    presetsLabel.className = "w10-color-picker__presets-label";
    presetsLabel.textContent = "预设颜色";
    const presetsToggle = document.createElement("button");
    presetsToggle.type = "button";
    presetsToggle.className =
      "w10-color-picker__presets-toggle w10-button w10-button--subtle w10-button--small w10-button--motion";
    const presetsToggleIcon = document.createElement("span");
    presetsToggleIcon.className = "w10-color-picker__presets-toggle-icon";
    presetsToggleIcon.setAttribute("aria-hidden", "true");
    presetsToggle.appendChild(presetsToggleIcon);
    presetsHeader.appendChild(presetsLabel);
    presetsHeader.appendChild(presetsToggle);

    const presetsDrawer = document.createElement("div");
    presetsDrawer.className = "w10-color-picker__presets-drawer";

    const presets = document.createElement("div");
    presets.className = "w10-color-picker__presets";
    presets.setAttribute("role", "group");
    presets.setAttribute("aria-label", "预设颜色");
    presetsDrawer.appendChild(presets);

    let presetsHidden = this._readPresetsHidden();
    const syncPresetsVisibility = () => {
      presetsDrawer.classList.toggle("is-open", !presetsHidden);
      presetsDrawer.toggleAttribute("inert", presetsHidden);
      presetsDrawer.setAttribute("aria-hidden", String(presetsHidden));
      presetsToggle.setAttribute("aria-expanded", String(!presetsHidden));
      const label = presetsHidden ? "显示预设颜色" : "隐藏预设颜色";
      presetsToggle.title = label;
      presetsToggle.setAttribute("aria-label", label);
      presetsToggleIcon.textContent = presetsHidden ? "\uE70D" : "\uE70E";
    };
    presetsToggle.addEventListener("click", () => {
      presetsHidden = !presetsHidden;
      this._writePresetsHidden(presetsHidden);
      syncPresetsVisibility();
    });
    syncPresetsVisibility();

    W10ColorPicker.PRESETS.forEach((presetHex) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "w10-color-picker__preset";
      btn.style.backgroundColor = presetHex;
      btn.title = presetHex.toUpperCase();
      btn.setAttribute("aria-label", `使用颜色 ${presetHex.toUpperCase()}`);
      btn.addEventListener("click", () => {
        this._applyHex(presetHex, { emitInput: true, updateHsv: true });
      });
      presets.appendChild(btn);
    });

    presetsSection.appendChild(presetsHeader);
    presetsSection.appendChild(presetsDrawer);

    // 操作按钮
    const actions = document.createElement("div");
    actions.className = "w10-color-picker__actions";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className =
      "w10-button w10-button--standard w10-button--medium w10-button--motion";
    cancelBtn.textContent = "取消";
    cancelBtn.addEventListener("click", () => this._cancel());
    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className =
      "w10-button w10-button--accent w10-button--medium w10-button--motion";
    confirmBtn.textContent = "确定";
    confirmBtn.addEventListener("click", () => this._commit());
    actions.appendChild(cancelBtn);
    actions.appendChild(confirmBtn);

    body.appendChild(area);
    body.appendChild(hue);
    body.appendChild(formatRow);
    body.appendChild(row);
    body.appendChild(presetsSection);
    body.appendChild(actions);
    popup.appendChild(body);
    document.body.appendChild(popup);

    this.popup = popup;
    this.area = area;
    this.areaThumb = areaThumb;
    this.hue = hue;
    this.hueThumb = hueThumb;
    this.codeInput = codeInput;
    this.formatRow = formatRow;
    this.formatButtons = formatButtons;
    this.origPreview = origPreview;
    this.currPreview = currPreview;

    this._bindDrag(area, "sv");
    this._bindDrag(hue, "hue");
    this._bindAreaKeyboard(area);
    this._bindHueKeyboard(hue);
    this._bindCodeInput(codeInput);
    this._updateFormatButtons();
    this._applyCodeInputMeta();

    this._renderPopup({ updateHexInput: true });

    this.trigger.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", this._onDocPointerDown, true);
    document.addEventListener("keydown", this._onDocKeyDown, true);
    this._cleanupViewport = W10Popup.watchViewport(popup, () => {
      if (this.open && this.popup) this._positionPopup();
    });

    this._rafReveal = requestAnimationFrame(() => {
      this._rafReveal = 0;
      if (!this.open || !this.popup) return;
      this._positionPopup();
      this.popup.style.visibility = "visible";
      this.popup.classList.add("w10-popup--open-y");
      if (this.area) {
        this.area.focus({ preventScroll: true });
      }
    });
  }

  _positionPopup() {
    if (!this.popup || !this.trigger) return;
    W10Popup.positionAnchored(this.trigger, this.popup, {
      placement: "bottom",
      align: "start",
      offset: 4,
    });
  }

  _close(restoreFocus = false) {
    if (!this.open) return;
    this.open = false;
    this._dragging = null;

    if (this._rafReveal) {
      cancelAnimationFrame(this._rafReveal);
      this._rafReveal = 0;
    }
    document.removeEventListener("pointerdown", this._onDocPointerDown, true);
    document.removeEventListener("keydown", this._onDocKeyDown, true);
    if (this._cleanupViewport) {
      this._cleanupViewport();
      this._cleanupViewport = null;
    }
    if (this.popup) {
      this.popup.remove();
    }

    this.popup = null;
    this.area = null;
    this.areaThumb = null;
    this.hue = null;
    this.hueThumb = null;
    this.codeInput = null;
    this.formatRow = null;
    this.formatButtons = [];
    this.origPreview = null;
    this.currPreview = null;

    if (this.trigger) {
      this.trigger.setAttribute("aria-expanded", "false");
      if (restoreFocus) {
        this.trigger.focus({ preventScroll: true });
      }
    }
  }

  _renderPopup({ updateHexInput = true } = {}) {
    if (!this.popup || !this.area || !this.hue) return;
    const h = ((this.hsv.h % 360) + 360) % 360;
    const s = this._clamp(this.hsv.s, 0, 100);
    const v = this._clamp(this.hsv.v, 0, 100);

    this.area.style.background =
      `linear-gradient(to top, #000000, rgba(0, 0, 0, 0)), ` +
      `linear-gradient(to right, #ffffff, hsl(${h}, 100%, 50%))`;
    this.areaThumb.style.left = `${s}%`;
    this.areaThumb.style.top = `${100 - v}%`;
    this.areaThumb.style.backgroundColor = this.hex;
    this.area.setAttribute(
      "aria-valuetext",
      `饱和度 ${Math.round(s)}%，明度 ${Math.round(v)}%`,
    );

    this.hueThumb.style.left = `${(h / 360) * 100}%`;
    this.hue.setAttribute("aria-valuenow", String(Math.round(h)));
    this.hue.setAttribute("aria-valuetext", `${Math.round(h)}°`);

    this.origPreview.style.backgroundColor = this.originalHex;
    this.currPreview.style.backgroundColor = this.hex;

    if (
      updateHexInput &&
      this.codeInput &&
      document.activeElement !== this.codeInput
    ) {
      this.codeInput.value = this._formatCodeValue(this.hex, this.format);
    }
  }

  _setColor(hex, { emit = null, updateHexInput = true } = {}) {
    const normalized = this._normalizeHex(hex) || this.hex;
    this.hex = normalized;
    this._updateTrigger();
    if (this.open) {
      this._renderPopup({ updateHexInput });
    }
    if (emit) {
      this._suppressNativeSync = true;
      this.native.value = normalized;
      this._suppressNativeSync = false;
      this.native.dispatchEvent(new Event(emit, { bubbles: true }));
    }
  }

  _applyHsv({ emitInput = true, updateHexInput = true } = {}) {
    const hex = ColorUtils.hsvToHex(this.hsv.h, this.hsv.s, this.hsv.v);
    this._setColor(hex, {
      emit: emitInput ? "input" : null,
      updateHexInput,
    });
  }

  _applyHex(
    hex,
    { emitInput = true, updateHsv = true, updateHexInput = true } = {},
  ) {
    const normalized = this._normalizeHex(hex);
    if (!normalized) return;
    if (updateHsv) {
      const prevHue = this.hsv?.h ?? 0;
      const parsed = ColorUtils.hexToHsv(normalized);
      if (parsed.s === 0) parsed.h = prevHue;
      this.hsv = parsed;
    }
    this._setColor(normalized, {
      emit: emitInput ? "input" : null,
      updateHexInput,
    });
  }

  _commit() {
    if (!this.open) return;
    const changed = this.hex !== this.originalHex;
    if (changed) {
      this._suppressNativeSync = true;
      this.native.value = this.hex;
      this._suppressNativeSync = false;
      this.native.dispatchEvent(new Event("change", { bubbles: true }));
    }
    this._close(true);
  }

  _cancel() {
    if (!this.open) return;
    const original = this.originalHex;
    const current = this.hex;
    if (current !== original) {
      this._suppressNativeSync = true;
      this.native.value = original;
      this._suppressNativeSync = false;
      this.native.dispatchEvent(new Event("input", { bubbles: true }));
      this.hex = original;
      const parsed = ColorUtils.hexToHsv(original);
      if (parsed.s === 0) parsed.h = this.hsv?.h ?? 0;
      this.hsv = parsed;
      this._updateTrigger();
    }
    this._close(true);
  }

  _bindDrag(el, kind) {
    const updateFromPointer = (event) => {
      if (kind === "sv") {
        const rect = this.area.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const x = this._clamp((event.clientX - rect.left) / rect.width, 0, 1);
        const y = this._clamp((event.clientY - rect.top) / rect.height, 0, 1);
        this.hsv.s = this._round1(x * 100);
        this.hsv.v = this._round1((1 - y) * 100);
      } else {
        const rect = this.hue.getBoundingClientRect();
        if (rect.width <= 0) return;
        const x = this._clamp((event.clientX - rect.left) / rect.width, 0, 1);
        this.hsv.h = Math.min(360, this._round1(x * 360));
      }
      this._applyHsv({ emitInput: true });
    };

    el.addEventListener("pointerdown", (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      this._dragging = kind;
      if (typeof el.setPointerCapture === "function") {
        try {
          el.setPointerCapture(event.pointerId);
        } catch (e) {
          // ignore pointer capture errors
        }
      }
      el.focus({ preventScroll: true });
      updateFromPointer(event);
    });
    el.addEventListener("pointermove", (event) => {
      if (this._dragging !== kind) return;
      updateFromPointer(event);
    });
    const endDrag = (event) => {
      if (this._dragging !== kind) return;
      this._dragging = null;
      if (typeof el.releasePointerCapture === "function") {
        try {
          el.releasePointerCapture(event.pointerId);
        } catch (e) {
          // ignore pointer capture errors
        }
      }
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
    el.addEventListener("lostpointercapture", () => {
      if (this._dragging === kind) this._dragging = null;
    });
  }

  _bindAreaKeyboard(area) {
    area.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 10 : 1;
      let handled = true;
      switch (event.key) {
        case "ArrowLeft":
          this.hsv.s = this._clamp(this.hsv.s - step, 0, 100);
          break;
        case "ArrowRight":
          this.hsv.s = this._clamp(this.hsv.s + step, 0, 100);
          break;
        case "ArrowUp":
          this.hsv.v = this._clamp(this.hsv.v + step, 0, 100);
          break;
        case "ArrowDown":
          this.hsv.v = this._clamp(this.hsv.v - step, 0, 100);
          break;
        case "Home":
          this.hsv.s = 0;
          break;
        case "End":
          this.hsv.s = 100;
          break;
        default:
          handled = false;
      }
      if (!handled) return;
      event.preventDefault();
      event.stopPropagation();
      this._applyHsv({ emitInput: true });
    });
  }

  _bindHueKeyboard(hue) {
    hue.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 10 : 1;
      let next = this.hsv.h;
      let handled = true;
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowDown":
          next = (next - step + 360) % 360;
          break;
        case "ArrowRight":
        case "ArrowUp":
          next = (next + step) % 360;
          break;
        case "PageDown":
          next = (next - 10 + 360) % 360;
          break;
        case "PageUp":
          next = (next + 10) % 360;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = 359.9;
          break;
        default:
          handled = false;
      }
      if (!handled) return;
      event.preventDefault();
      event.stopPropagation();
      this.hsv.h = next;
      this._applyHsv({ emitInput: true });
    });
  }

  _formatCodeValue(hex, format = this.format) {
    const normalized = this._normalizeHex(hex) || this.hex;
    if (format === "rgb") {
      const { r, g, b } = ColorUtils.hexToRgb(normalized);
      return `${r}, ${g}, ${b}`;
    }
    if (format === "hsl") {
      const { h, s, l } = ColorUtils.hexToHsl(normalized);
      return `${h}, ${s}, ${l}`;
    }
    return normalized.toUpperCase();
  }

  _getFormatMeta(format = this.format) {
    if (format === "rgb") {
      return {
        placeholder: "0, 120, 215",
        ariaLabel: "RGB 颜色值，使用半角逗号分隔",
        maxLength: 15,
      };
    }
    if (format === "hsl") {
      return {
        placeholder: "210, 100, 50",
        ariaLabel: "HSL 颜色值，使用半角逗号分隔",
        maxLength: 15,
      };
    }
    return {
      placeholder: "#000000",
      ariaLabel: "十六进制颜色值",
      maxLength: 7,
    };
  }

  _applyCodeInputMeta() {
    if (!this.codeInput) return;
    const meta = this._getFormatMeta(this.format);
    this.codeInput.placeholder = meta.placeholder;
    this.codeInput.maxLength = meta.maxLength;
    this.codeInput.setAttribute("aria-label", meta.ariaLabel);
  }

  _updateFormatButtons() {
    (this.formatButtons || []).forEach((btn) => {
      const active = btn.dataset.format === this.format;
      btn.classList.toggle("w10-button--accent", active);
      btn.classList.toggle("w10-button--standard", !active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  _setFormat(format) {
    if (!["hex", "rgb", "hsl"].includes(format)) return;
    this.format = format;
    this._updateFormatButtons();
    this._applyCodeInputMeta();
    if (this.codeInput) {
      this.codeInput.value = this._formatCodeValue(this.hex, this.format);
    }
  }

  _parseCodeValue(raw, format = this.format) {
    if (typeof raw !== "string") return null;
    let text = raw.trim().replace(/，/g, ",");
    if (!text) return null;

    if (format === "hex") {
      return this._normalizeHex(text.replace(/\s+/g, ""));
    }

    const wrapperMatch = text.match(/^(rgba?|hsla?)\s*\(([\s\S]*)\)\s*$/i);
    if (wrapperMatch) {
      text = wrapperMatch[2];
    }

    const tokens = text.split(/[\s,]+/).filter(Boolean);
    if (tokens.length !== 3) return null;

    const nums = tokens.map((token) => {
      const cleaned = token.replace(/[°%]/g, "");
      if (!/^[-+]?\d*\.?\d+$/.test(cleaned)) return NaN;
      return Number(cleaned);
    });
    if (!nums.every((n) => Number.isFinite(n))) return null;

    if (format === "rgb") {
      const r = Math.max(0, Math.min(255, Math.round(nums[0])));
      const g = Math.max(0, Math.min(255, Math.round(nums[1])));
      const b = Math.max(0, Math.min(255, Math.round(nums[2])));
      return ColorUtils.rgbToHex(`rgb(${r}, ${g}, ${b})`).toUpperCase();
    }

    const h = ((Math.round(nums[0]) % 360) + 360) % 360;
    const s = Math.max(0, Math.min(100, Math.round(nums[1])));
    const l = Math.max(0, Math.min(100, Math.round(nums[2])));
    return ColorUtils.hslToHex(h, s, l).toUpperCase();
  }

  _detectFormat(text) {
    const raw = String(text || "").trim().replace(/，/g, ",");
    if (!raw) return null;
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return "hex";
    if (/^rgba?\s*\(/i.test(raw)) return "rgb";
    if (/^hsla?\s*\(/i.test(raw)) return "hsl";
    if (!raw.includes(",") && /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
      return "hex";
    }
    if (/[%°]/.test(raw)) return "hsl";
    if (raw.includes(",")) {
      const tokens = raw.split(/[\s,]+/).filter(Boolean);
      if (
        tokens.length === 3 &&
        tokens.every((token) =>
          /^[-+]?\d*\.?\d+$/.test(token.replace(/[°%]/g, "")),
        )
      ) {
        if (this.format === "hsl") return "hsl";
        if (this.format === "rgb") return "rgb";
        return tokens.some((token) => Number(token) > 255) ? "hsl" : "rgb";
      }
    }
    return null;
  }

  _fillFromPastedText(text) {
    const detected = this._detectFormat(text);
    const targetFormat = detected || this.format;
    const parsed = this._parseCodeValue(text, targetFormat);

    if (parsed) {
      if (targetFormat !== this.format) {
        this.format = targetFormat;
        this._updateFormatButtons();
        this._applyCodeInputMeta();
      }
      if (this.codeInput) {
        this.codeInput.value = this._formatCodeValue(parsed, this.format);
      }
      this._applyHex(parsed, {
        emitInput: true,
        updateHsv: true,
        updateHexInput: false,
      });
      return;
    }

    if (this.codeInput) {
      this.codeInput.value = text.replace(/，/g, ",").trim();
    }
  }

  _bindCodeInput(codeInput) {
    codeInput.addEventListener("input", () => {
      let raw = codeInput.value;
      if (raw.includes("，")) {
        raw = raw.replace(/，/g, ",");
        codeInput.value = raw;
      }
      const parsed = this._parseCodeValue(raw, this.format);
      if (!parsed) return;
      this._applyHex(parsed, {
        emitInput: true,
        updateHsv: true,
        updateHexInput: false,
      });
    });

    codeInput.addEventListener("paste", (event) => {
      const clipboard = event.clipboardData || window.clipboardData;
      if (!clipboard) return;
      const text = clipboard.getData("text");
      if (!text || !text.trim()) return;
      event.preventDefault();
      this._fillFromPastedText(text);
    });

    codeInput.addEventListener("blur", () => {
      const parsed = this._parseCodeValue(codeInput.value, this.format);
      if (parsed) {
        this._applyHex(parsed, {
          emitInput: true,
          updateHsv: true,
          updateHexInput: false,
        });
      }
      codeInput.value = this._formatCodeValue(this.hex, this.format);
    });

    codeInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        const parsed = this._parseCodeValue(codeInput.value, this.format);
        if (!parsed) {
          codeInput.value = this._formatCodeValue(this.hex, this.format);
          return;
        }
        this._applyHex(parsed, {
          emitInput: true,
          updateHsv: true,
          updateHexInput: false,
        });
        this._commit();
      }
    });
  }
}

(function enhanceColorInputs() {
  document
    .querySelectorAll('input[type="color"].w10-color-picker__native')
    .forEach((input) => {
      input._w10ColorPicker = new W10ColorPicker(input);
    });
})();
