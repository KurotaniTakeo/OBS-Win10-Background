/**
 * W10NumberInput 增强：把 input[type=number].config-input 包装为
 * Windows10-UI 风格的数字输入（自定义上下 spin 按钮、长按连续步进、
 * 键盘 Arrow/PageUp/PageDown/Home/End/Enter、min/max 钳制与提交）。
 *
 * 保留原 input 的 id / .config-input 类，value 读写与既有 change 监听不变。
 * 参考 Windows10-UI：components/W10NumberInput/W10NumberInput.vue
 */
class W10NumberInput {
  constructor(input) {
    this.input = input;
    this.wrapper = null;
    this.upBtn = null;
    this.downBtn = null;
    this.focused = false;
    this.holdTimer = null;
    this.repeatTimer = null;
    this._draft = input.value;
    this._min = this._parseBound(input.getAttribute("min"));
    this._max = this._parseBound(input.getAttribute("max"));
    const stepAttr = Number.parseFloat(input.getAttribute("step"));
    this._step = Number.isFinite(stepAttr) && stepAttr > 0 ? stepAttr : 1;
    this._precision = this._getStepPrecision(this._step);
    this._build();
  }

  _getStepPrecision(step) {
    if (!Number.isFinite(step) || step <= 0) return 0;
    const text = String(step).toLowerCase();
    if (text.includes("e")) {
      const parts = text.split("e");
      const decimals = (parts[0].split(".")[1] || "").length;
      const exponent = Number(parts[1]);
      return Math.max(0, decimals - exponent);
    }
    const dotIndex = text.indexOf(".");
    return dotIndex === -1 ? 0 : text.length - dotIndex - 1;
  }

  _parseBound(raw) {
    if (raw === null || raw === "") return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  _build() {
    const input = this.input;
    const wrapper = document.createElement("div");
    wrapper.className =
      "w10-number-input w10-number-input--medium w10-number-input--motion";
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);

    input.classList.remove(
      "w10-input",
      "w10-input--small",
      "w10-input--medium",
      "w10-input--large",
      "w10-input--motion",
    );
    input.classList.add("w10-number-input__control");
    input.type = "text";
    input.setAttribute("inputmode", "decimal");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("role", "spinbutton");
    if (this._min !== undefined) {
      input.setAttribute("aria-valuemin", String(this._min));
    }
    if (this._max !== undefined) {
      input.setAttribute("aria-valuemax", String(this._max));
    }
    if (!input.getAttribute("aria-label")) {
      const section = input.closest(".config-section");
      const label = section ? section.querySelector(".config-label") : null;
      const labelText = label ? label.textContent.trim() : "";
      if (labelText) input.setAttribute("aria-label", labelText);
    }

    const spin = document.createElement("span");
    spin.className = "w10-number-input__spin";
    const upBtn = this._createSpinButton("up", "增加");
    const downBtn = this._createSpinButton("down", "减少");
    spin.appendChild(upBtn);
    spin.appendChild(downBtn);
    wrapper.appendChild(spin);

    this.wrapper = wrapper;
    this.upBtn = upBtn;
    this.downBtn = downBtn;

    // 兼容：外部（config-manager.js / 事件绑定）写 input.value 时同步按钮与 aria 状态
    const self = this;
    const valueDescriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    );
    Object.defineProperty(input, "value", {
      configurable: true,
      enumerable: true,
      get() {
        return valueDescriptor.get.call(this);
      },
      set(value) {
        valueDescriptor.set.call(this, value);
        if (!self.focused) self._draft = String(value ?? "");
        self._syncVisualState();
      },
    });

    input.addEventListener("input", () => this._handleInput());
    input.addEventListener("keydown", (event) => this._handleKeydown(event));
    input.addEventListener("focus", () => this._handleFocus());
    input.addEventListener("blur", () => this._handleBlur());

    this._syncVisualState();
  }

  _createSpinButton(direction, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "w10-number-input__spin-button";
    button.tabIndex = -1;
    button.setAttribute("aria-label", label);
    button.innerHTML =
      direction === "up"
        ? '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M3 10l5-5 5 5"/></svg>'
        : '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M3 6l5 5 5-5"/></svg>';

    const dir = direction === "up" ? 1 : -1;
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      this._startHold(dir);
    });
    button.addEventListener("pointerup", () => this._stopHold());
    button.addEventListener("pointerleave", () => this._stopHold());
    button.addEventListener("pointercancel", () => this._stopHold());
    button.addEventListener("click", (event) => {
      if (event.detail === 0) this._stepBy(dir);
    });
    return button;
  }

  _format(value) {
    if (value === null || value === undefined || Number.isNaN(value)) return "";
    return String(this._round(Number(value)));
  }

  _round(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return number;
    if (this._precision <= 0) return Math.round(number);
    return Number(number.toFixed(this._precision));
  }

  _clamp(value) {
    let next = value;
    if (this._min !== undefined) next = Math.max(this._min, next);
    if (this._max !== undefined) next = Math.min(this._max, next);
    return next;
  }

  _readNumber() {
    const text = this.input.value.trim();
    if (text === "" || text === "-" || text === "." || text === "-.") return null;
    const parsed = Number(text);
    return Number.isNaN(parsed) ? null : parsed;
  }

  _currentValue() {
    const value = this._readNumber();
    if (value !== null) return value;
    return this._min !== undefined ? this._min : 0;
  }

  _setValue(next) {
    const prev = this._readNumber();
    const text = this._format(next);
    this.input.value = text;
    if (!this.focused) this._draft = text;
    this._syncVisualState();
    if (next !== prev) {
      this.input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  _commit() {
    const text = this.input.value.trim();
    if (text === "" || text === "-" || text === "." || text === "-.") {
      this.input.value = "";
      this._draft = "";
      this._syncVisualState();
      return;
    }
    const parsed = Number(text);
    if (Number.isNaN(parsed)) {
      this.input.value = this._draft;
      this._syncVisualState();
      return;
    }
    this._setValue(this._clamp(this._round(parsed)));
    this._draft = this.input.value;
  }

  _stepBy(direction, multiplier = 1) {
    if (this.input.disabled || this.input.readOnly) return;
    this._setValue(
      this._clamp(
        this._round(this._currentValue() + direction * this._step * multiplier),
      ),
    );
  }

  _startHold(direction) {
    this._stopHold();
    this._stepBy(direction);
    this.holdTimer = window.setTimeout(() => {
      this.holdTimer = null;
      this.repeatTimer = window.setInterval(() => this._stepBy(direction), 60);
    }, 400);
  }

  _stopHold() {
    if (this.holdTimer !== null) {
      window.clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
    if (this.repeatTimer !== null) {
      window.clearInterval(this.repeatTimer);
      this.repeatTimer = null;
    }
  }

  _handleInput() {
    const el = this.input;
    const pattern =
      this._precision > 0
        ? new RegExp("^-?\\d*(\\.\\d{0," + this._precision + "})?$")
        : /^-?\d*$/;
    if (!pattern.test(el.value)) {
      el.value = this._draft;
      return;
    }
    this._draft = el.value;
    this._syncVisualState();
  }

  _handleKeydown(event) {
    const multiplier = event.shiftKey ? 10 : 1;
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        this._stepBy(1, multiplier);
        break;
      case "ArrowDown":
        event.preventDefault();
        this._stepBy(-1, multiplier);
        break;
      case "PageUp":
        event.preventDefault();
        this._stepBy(1, 10);
        break;
      case "PageDown":
        event.preventDefault();
        this._stepBy(-1, 10);
        break;
      case "Home":
        if (this._min !== undefined) {
          event.preventDefault();
          this._setValue(this._min);
        }
        break;
      case "End":
        if (this._max !== undefined) {
          event.preventDefault();
          this._setValue(this._max);
        }
        break;
      case "Enter":
        event.preventDefault();
        this._commit();
        break;
      default:
        break;
    }
  }

  _handleFocus() {
    this.focused = true;
    this._draft = this.input.value;
    this.wrapper.classList.add("w10-number-input--focused");
  }

  _handleBlur() {
    this.focused = false;
    this.wrapper.classList.remove("w10-number-input--focused");
    this._commit();
    this._syncVisualState();
  }

  _syncVisualState() {
    if (!this.wrapper) return;
    const value = this._readNumber();
    const current =
      value !== null ? value : this._min !== undefined ? this._min : 0;
    const readonly = this.input.readOnly;
    const disabled = this.input.disabled;
    const canIncrease =
      !disabled &&
      !readonly &&
      (this._max === undefined || current < this._max);
    const canDecrease =
      !disabled &&
      !readonly &&
      (this._min === undefined || current > this._min);

    if (this.upBtn) this.upBtn.disabled = !canIncrease;
    if (this.downBtn) this.downBtn.disabled = !canDecrease;

    if (value !== null) {
      this.input.setAttribute("aria-valuenow", String(value));
    } else {
      this.input.removeAttribute("aria-valuenow");
    }

    this.wrapper.classList.toggle("w10-number-input--disabled", disabled);
    this.wrapper.classList.toggle("w10-number-input--readonly", readonly);
  }
}

(function enhanceNumberInputs() {
  document
    .querySelectorAll('input[type="number"].config-input:not([data-w10-slider])')
    .forEach((input) => {
      input._w10NumberInput = new W10NumberInput(input);
    });
})();
