/**
 * W10Slider：把标记了 data-w10-slider 的数字输入增强为 Windows10-UI 风格滑块。
 * 视觉与交互参考 Windows10-UI：components/W10Slider/W10Slider.vue。
 * 原 input 保留为值和 change 事件的来源，配置读写逻辑无需改动；
 * 右侧数值可点击后直接输入，回车或失焦提交，Esc 取消。
 */
class W10Slider {
  constructor(input) {
    this.input = input;
    this.wrapper = null;
    this.body = null;
    this.range = null;
    this.track = null;
    this.thumb = null;
    this.valueButton = null;
    this.valueNumber = null;
    this.editorWrap = null;
    this.editor = null;
    this.dragging = false;
    this.editing = false;
    this._trackWidth = 0;
    this._pointerRect = null;
    this._pendingClientX = null;
    this._rafId = 0;

    this._min = this._parseBound(input.getAttribute("min"), 0);
    this._max = this._parseBound(input.getAttribute("max"), 100);
    if (this._max < this._min) this._max = this._min;
    const stepAttr = Number.parseFloat(input.getAttribute("step"));
    this._step =
      Number.isFinite(stepAttr) && stepAttr > 0
        ? stepAttr
        : Math.max(1, Math.round(this._max - this._min) || 1);
    this._precision = this._getStepPrecision(this._step);
    this._suffix = input.getAttribute("data-w10-slider-suffix") || "";
    this._ariaLabel =
      input.getAttribute("aria-label") ||
      input.getAttribute("data-w10-slider-label") ||
      "滑块";

    this._build();
    this._installValueProxy();
    this._value = this._normalize(this._nativeGet());
    this._committedValue = this._value;
    this._render();
    this._syncStaticState();
    this._observeSize();
  }

  _parseBound(raw, fallback) {
    if (raw === null || raw === "") return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  _getStepPrecision(step) {
    const text = String(step).toLowerCase();
    if (text.includes("e")) {
      const parts = text.split("e");
      const decimals = (parts[0].split(".")[1] || "").length;
      return Math.max(0, decimals - Number(parts[1] || 0));
    }
    const dotIndex = text.indexOf(".");
    return dotIndex === -1 ? 0 : text.length - dotIndex - 1;
  }

  _round(value) {
    if (!Number.isFinite(value)) return value;
    if (this._precision <= 0) return Math.round(value);
    return Number(value.toFixed(this._precision));
  }

  _normalize(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return this._min;
    const clamped = Math.min(this._max, Math.max(this._min, number));
    const steps = Math.round((clamped - this._min) / this._step);
    const snapped = this._min + steps * this._step;
    return this._round(Math.min(this._max, Math.max(this._min, snapped)));
  }

  _format(value) {
    if (!Number.isFinite(value)) return "";
    const number =
      this._precision > 0 ? Number(value.toFixed(this._precision)) : Math.round(value);
    return String(number);
  }

  _nativeGet() {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    );
    return descriptor.get.call(this.input);
  }

  _nativeSet(value) {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    );
    descriptor.set.call(this.input, String(value));
  }

  _installValueProxy() {
    const self = this;
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    );
    Object.defineProperty(this.input, "value", {
      configurable: true,
      enumerable: true,
      get() {
        return descriptor.get.call(this);
      },
      set(value) {
        descriptor.set.call(this, value);
        self._syncFromNative();
      },
    });
  }

  _build() {
    const input = this.input;
    const wrapper = document.createElement("div");
    wrapper.className = "w10-slider w10-slider--motion";

    const row = document.createElement("div");
    row.className = "w10-slider__row";

    const body = document.createElement("div");
    body.className = "w10-slider__body";

    const range = document.createElement("input");
    range.type = "range";
    range.className = "w10-slider__input";
    range.min = String(this._min);
    range.max = String(this._max);
    range.step = String(this._step);
    range.setAttribute("aria-label", this._ariaLabel);

    const track = document.createElement("span");
    track.className = "w10-slider__track";
    track.setAttribute("aria-hidden", "true");
    const fill = document.createElement("span");
    fill.className = "w10-slider__fill";
    track.appendChild(fill);

    const thumb = document.createElement("span");
    thumb.className = "w10-slider__thumb";
    thumb.setAttribute("aria-hidden", "true");

    body.appendChild(range);
    body.appendChild(track);
    body.appendChild(thumb);

    const valueWrap = document.createElement("div");
    valueWrap.className = "w10-slider__value";

    const valueButton = document.createElement("button");
    valueButton.type = "button";
    valueButton.className = "w10-slider__value-button";
    valueButton.setAttribute("aria-label", "输入数值");
    const valueNumber = document.createElement("span");
    valueNumber.className = "w10-slider__value-number";
    valueButton.appendChild(valueNumber);
    if (this._suffix) {
      const suffix = document.createElement("span");
      suffix.className = "w10-slider__value-suffix";
      suffix.textContent = this._suffix;
      valueButton.appendChild(suffix);
    }

    const editorWrap = document.createElement("span");
    editorWrap.className = "w10-slider__editor-wrap";
    editorWrap.hidden = true;
    const editor = document.createElement("input");
    editor.type = "text";
    editor.className = "w10-slider__editor";
    editor.inputMode = "decimal";
    editor.autocomplete = "off";
    editor.setAttribute("aria-label", `${this._ariaLabel}，请输入数值`);
    editorWrap.appendChild(editor);
    if (this._suffix) {
      const editorSuffix = document.createElement("span");
      editorSuffix.className = "w10-slider__value-suffix";
      editorSuffix.textContent = this._suffix;
      editorWrap.appendChild(editorSuffix);
    }

    valueWrap.appendChild(valueButton);
    valueWrap.appendChild(editorWrap);
    row.appendChild(body);
    row.appendChild(valueWrap);
    wrapper.appendChild(row);

    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    input.hidden = true;
    input.classList.add("w10-slider__native");

    this.wrapper = wrapper;
    this.body = body;
    this.range = range;
    this.track = track;
    this.thumb = thumb;
    this.valueButton = valueButton;
    this.valueNumber = valueNumber;
    this.editorWrap = editorWrap;
    this.editor = editor;

    this._bindSliderEvents();
    this._bindEditorEvents();
  }

  _bindSliderEvents() {
    this.body.addEventListener("pointerenter", () => this._measureTrack());
    this.range.addEventListener("focus", () => this._measureTrack());
    this.range.addEventListener("blur", () => {
      this.wrapper.classList.remove("w10-slider--pointer-focus");
    });
    this.range.addEventListener("keydown", () => {
      this.wrapper.classList.remove("w10-slider--pointer-focus");
    });

    this.body.addEventListener("pointerdown", (event) => {
      if (this.input.disabled) return;
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      this.wrapper.classList.add("w10-slider--pointer-focus");
      this._cancelPendingPointer();
      this._pointerRect = this.body.getBoundingClientRect();
      if (this._pointerRect.width > 0) {
        this._trackWidth = this._pointerRect.width;
      }
      this.dragging = true;
      this.wrapper.classList.add("w10-slider--dragging");
      if (typeof this.body.setPointerCapture === "function") {
        this.body.setPointerCapture(event.pointerId);
      }
      this.range.focus();
      this._applyPointerX(event.clientX);
    });

    this.body.addEventListener("pointermove", (event) => {
      if (!this.dragging) return;
      this._pendingClientX = event.clientX;
      if (this._rafId) return;
      this._rafId = window.requestAnimationFrame(() => {
        this._rafId = 0;
        if (!this.dragging || this._pendingClientX === null) return;
        const clientX = this._pendingClientX;
        this._pendingClientX = null;
        this._applyPointerX(clientX);
      });
    });

    const finishDrag = (event) => {
      if (!this.dragging) return;
      this._cancelPendingPointer();
      if (event.type === "pointerup") {
        this._applyPointerX(event.clientX);
      }
      this.dragging = false;
      this._pointerRect = null;
      this.wrapper.classList.remove("w10-slider--dragging");
      if (typeof this.body.releasePointerCapture === "function") {
        this.body.releasePointerCapture(event.pointerId);
      }
      this._commit();
    };
    this.body.addEventListener("pointerup", finishDrag);
    this.body.addEventListener("pointercancel", finishDrag);

    this.range.addEventListener("input", () => {
      this._setFromControl(Number(this.range.value));
    });
    this.range.addEventListener("change", () => {
      this._commit();
    });
  }

  _bindEditorEvents() {
    this.valueButton.addEventListener("click", () => this._beginEdit());

    this.editor.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this._finishEdit(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this._finishEdit(false);
      }
    });
    this.editor.addEventListener("blur", () => {
      if (this.editing) this._finishEdit(true, false);
    });
  }

  _observeSize() {
    this._measureTrack();
    if (typeof ResizeObserver === "undefined") return;
    this._resizeObserver = new ResizeObserver(() => this._measureTrack());
    this._resizeObserver.observe(this.body);
  }

  _measureTrack() {
    const width = this.body.getBoundingClientRect().width;
    if (width === this._trackWidth) return;
    this._trackWidth = width;
    this._render();
  }

  _cancelPendingPointer() {
    if (this._rafId) {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    this._pendingClientX = null;
  }

  _applyPointerX(clientX) {
    const rect = this._pointerRect;
    if (!rect || rect.width === 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const raw = this._min + ratio * (this._max - this._min);
    this._setFromControl(raw);
  }

  _setFromControl(value) {
    this._value = this._normalize(value);
    this._render();
  }

  _commit() {
    if (this._value === this._committedValue) {
      this._render();
      return;
    }
    this._nativeSet(this._format(this._value));
    this._committedValue = this._value;
    this.input.dispatchEvent(new Event("change", { bubbles: true }));
    this._syncFromNative();
  }

  _syncFromNative() {
    if (!this.wrapper) return;
    this._value = this._normalize(this._nativeGet());
    this._committedValue = this._value;
    this._render();
    this._syncStaticState();
  }

  _beginEdit() {
    if (this.input.disabled || this.editing) return;
    this.editing = true;
    this.valueButton.hidden = true;
    this.editorWrap.hidden = false;
    this.editor.value = this._format(this._value);
    this.editor.focus();
    this.editor.select();
  }

  _finishEdit(commit, restoreFocus = true) {
    if (!this.editing) return;
    this.editing = false;
    const text = this.editor.value.trim();
    let next = this._value;
    if (commit && text !== "") {
      const parsed = Number(text);
      if (Number.isFinite(parsed)) next = parsed;
    }
    this.editorWrap.hidden = true;
    this.valueButton.hidden = false;
    this.editor.value = "";
    if (restoreFocus) this.valueButton.focus();
    if (commit && text !== "") {
      this._setFromControl(next);
      this._commit();
    }
  }

  _render() {
    const span = this._max - this._min;
    const ratio = span === 0 ? 0 : (this._value - this._min) / span;
    const formatted = this._format(this._value);

    this.body.style.setProperty("--w10-slider-ratio", String(ratio));
    this.body.style.setProperty(
      "--w10-slider-position",
      `${ratio * this._trackWidth}px`,
    );
    this.range.value = formatted;
    this.range.setAttribute("aria-valuetext", formatted + this._suffix);
    this.valueNumber.textContent = formatted;
  }

  _syncStaticState() {
    const display = this._format(this._value) + this._suffix;
    this.valueButton.setAttribute(
      "aria-label",
      `编辑${this._ariaLabel}，当前 ${display}`,
    );
    this.wrapper.classList.toggle("w10-slider--disabled", this.input.disabled);
    this.range.disabled = this.input.disabled;
    this.valueButton.disabled = this.input.disabled;
  }
}

(function enhanceSliders() {
  document.querySelectorAll("input[data-w10-slider]").forEach((input) => {
    if (input._w10Slider) return;
    input._w10Slider = new W10Slider(input);
  });
})();
