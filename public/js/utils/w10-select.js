/**
 * W10Select 兼容层：把 #profile-selector 原生 <select> 增强为
 * Windows10-UI 风格的自定义下拉（触发框 + 浮层 + 展开动画 + 键盘导航 + ARIA）。
 *
 * 兼容设计：
 *   - 原生 <select id="profile-selector"> 保留在 DOM 中作为唯一数据源，
 *     config-manager.js 的 .value 读写、innerHTML 重建 options、options[selectedIndex].text、
 *     change 事件全部按原生方式继续工作。
 *   - 拦截 instance.value 的 setter，外部写 .value 时同步更新触发框文字。
 *   - MutationObserver 监听 options 的增删改（innerHTML 重建、重命名等）并同步。
 *   - 用户选择后写回原生 select.value 并派发冒泡的 change 事件，触发既有切换逻辑。
 *
 * 参考 Windows10-UI：
 *   components/W10Select/W10Select.vue
 *   composables/useListNavigation.ts
 *   composables/usePopup.ts（定位部分见 w10-popup.js）
 */
let w10SelectInstanceSeed = 0;

class W10Select {
  constructor(nativeSelect, options = {}) {
    this.native = nativeSelect;
    this.wrapper =
      nativeSelect.closest(".profile-selector-wrapper") ||
      nativeSelect.parentElement;
    this.trigger = null;
    this.valueEl = null;
    this.popup = null;
    this.list = null;
    this.open = false;
    this.activeIndex = -1;
    this.options = [];
    this._uid =
      nativeSelect.id || "w10-select-" + String(++w10SelectInstanceSeed);
    this._listboxId = this._uid + "-listbox";
    this._triggerId = this._uid + "-trigger";
    this._valueId = this._uid + "-value";
    this._placeholder = options.placeholder || "请选择";
    this._ariaLabel =
      options.ariaLabel ||
      nativeSelect.getAttribute("aria-label") ||
      this._resolveLabelText() ||
      "选择选项";
    this._rafReveal = 0;
    this._rafRun = 0;
    this._cleanupViewport = null;
    this._observer = null;

    this._onDocPointerDown = (event) => this._handleDocPointerDown(event);
    this._onDocKeyDown = (event) => this._handleDocKeyDown(event);

    this._enhance();
  }

  _resolveLabelText() {
    if (!this.native.id) return "";
    try {
      const label = document.querySelector(
        'label[for="' + CSS.escape(this.native.id) + '"]',
      );
      return label ? (label.textContent || "").trim() : "";
    } catch (error) {
      return "";
    }
  }

  get selectedIndex() {
    return this.native.selectedIndex;
  }

  get disabled() {
    return !!this.native.disabled;
  }

  _enhance() {
    const native = this.native;
    const self = this;

    // 兼容层：外部（config-manager.js）写 selector.value 时同步自定义 UI
    const valueDescriptor = Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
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
        self._syncFromNative();
      },
    });

    native.setAttribute("aria-hidden", "true");
    native.tabIndex = -1;
    native.classList.add("w10-select-native");
    if (self.native.id === "profile-selector") {
      native.classList.add("profile-selector");
    }

    const trigger = document.createElement("div");
    trigger.className =
      "w10-select w10-select--medium w10-select--motion" +
      (self.native.id === "profile-selector" ? " profile-select" : "");
    trigger.id = this._triggerId;
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("tabindex", "0");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", this._listboxId);
    trigger.setAttribute("aria-label", this._ariaLabel);
    trigger.innerHTML =
      '<span class="w10-select__value" id="' + this._valueId + '"></span>' +
      '<span class="w10-select__arrow" aria-hidden="true">' +
      '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false">' +
      '<path d="M3 6l5 5 5-5"/>' +
      "</svg>" +
      "</span>";

    // 紧跟原生 select 插入，避免带说明文本的设置项被追加到整段末尾后
    // 出现“说明文字在控件上方且间距过小”的错位。
    if (native.nextSibling) {
      this.wrapper.insertBefore(trigger, native.nextSibling);
    } else {
      this.wrapper.appendChild(trigger);
    }
    this.trigger = trigger;
    this.valueEl = trigger.querySelector(".w10-select__value");

    trigger.addEventListener("click", () => this._handleTriggerClick());
    trigger.addEventListener("keydown", (event) =>
      this._handleTriggerKeydown(event),
    );
    trigger.addEventListener("blur", () => {
      if (this.open) this.close(false);
    });

    // 外部直接派发 change 或逻辑切换时同步显示
    native.addEventListener("change", () => this._syncFromNative());

    // options 的 innerHTML 重建 / 文本修改 / disabled 等同步
    this._observer = new MutationObserver(() => this._syncFromNative());
    this._observer.observe(native, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["selected", "disabled", "label", "value"],
    });

    this._syncFromNative();
  }

  _readOptions() {
    return Array.from(this.native.options).map((option) => ({
      value: option.value,
      label: option.textContent || "",
      disabled: !!option.disabled,
    }));
  }

  _findFirstEnabled() {
    return this.options.findIndex((option) => !option.disabled);
  }

  _findLastEnabled() {
    for (let index = this.options.length - 1; index >= 0; index -= 1) {
      if (!this.options[index].disabled) return index;
    }
    return -1;
  }

  _syncFromNative() {
    const native = this.native;
    this.options = this._readOptions();
    const selectedIndex = native.selectedIndex;
    const current =
      selectedIndex >= 0 && selectedIndex < this.options.length
        ? this.options[selectedIndex]
        : null;

    if (this.valueEl) {
      this.valueEl.textContent = current ? current.label : this._placeholder;
      this.valueEl.classList.toggle(
        "w10-select__value--placeholder",
        !current,
      );
    }

    const disabled = this.disabled;
    this.trigger.classList.toggle("w10-select--disabled", disabled);
    if (disabled) {
      this.trigger.setAttribute("aria-disabled", "true");
      this.trigger.setAttribute("tabindex", "-1");
    } else {
      this.trigger.removeAttribute("aria-disabled");
      this.trigger.setAttribute("tabindex", "0");
    }
    if (disabled && this.open) {
      this.close(false);
      return;
    }

    if (this.open) {
      this._refreshPopupOptions();
    }
  }

  _buildOptionsFragment() {
    const fragment = document.createDocumentFragment();
    const selectedIndex = this.selectedIndex;

    this.options.forEach((option, index) => {
      const item = document.createElement("div");
      item.className = "w10-select__option";
      item.id = `${this._listboxId}-option-${index}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(index === selectedIndex));
      if (option.disabled) {
        item.setAttribute("aria-disabled", "true");
      }
      if (index === this.activeIndex) {
        item.classList.add("w10-select__option--active");
      }
      if (index === selectedIndex) {
        item.classList.add("w10-select__option--selected");
      }
      if (option.disabled) {
        item.classList.add("w10-select__option--disabled");
      }

      const label = document.createElement("span");
      label.className = "w10-select__option-label";
      label.textContent = option.label;
      item.appendChild(label);

      item.addEventListener("pointerenter", () => {
        if (!option.disabled) this._setActive(index);
      });
      item.addEventListener("click", () => {
        if (!option.disabled) this._selectOption(index);
      });

      fragment.appendChild(item);
    });

    return fragment;
  }

  _refreshPopupOptions() {
    if (!this.open || !this.list) return;
    const selectedIndex = this.selectedIndex;
    const activeOption = this.options[this.activeIndex];
    if (!activeOption || activeOption.disabled) {
      this.activeIndex =
        selectedIndex >= 0 && !this.options[selectedIndex]?.disabled
          ? selectedIndex
          : this._findFirstEnabled();
    }
    this.list.replaceChildren(this._buildOptionsFragment());
    this._updateAriaActiveDescendant();
  }

  _updateAriaActiveDescendant() {
    if (this.open && this.activeIndex >= 0) {
      this.trigger.setAttribute(
        "aria-activedescendant",
        `${this._listboxId}-option-${this.activeIndex}`,
      );
    } else {
      this.trigger.removeAttribute("aria-activedescendant");
    }
  }

  _setActive(index) {
    const option = this.options[index];
    if (!option || option.disabled) return;
    this.activeIndex = index;
    if (this.list) {
      this.list
        .querySelectorAll('[role="option"]')
        .forEach((row, rowIndex) => {
          row.classList.toggle(
            "w10-select__option--active",
            rowIndex === index,
          );
        });
    }
    this._updateAriaActiveDescendant();
    if (this.open && this.popup) {
      W10Popup.scrollRowIntoView(this.popup, index);
    }
  }

  _move(delta) {
    const total = this.options.length;
    if (total === 0) {
      this.activeIndex = -1;
      return;
    }
    let index = this.activeIndex;
    for (let step = 0; step < total; step += 1) {
      index += delta;
      if (index < 0 || index >= total) return;
      if (!this.options[index].disabled) {
        this._setActive(index);
        return;
      }
    }
  }

  _first() {
    const index = this._findFirstEnabled();
    if (index >= 0) this._setActive(index);
    else this.activeIndex = -1;
  }

  _last() {
    const index = this._findLastEnabled();
    if (index >= 0) this._setActive(index);
    else this.activeIndex = -1;
  }

  _cancelReveal() {
    if (this._rafReveal) {
      cancelAnimationFrame(this._rafReveal);
      this._rafReveal = 0;
    }
    if (this._rafRun) {
      cancelAnimationFrame(this._rafRun);
      this._rafRun = 0;
    }
  }

  _scheduleReveal() {
    this._cancelReveal();
    // 与参考库一致：几何先以隐藏态写入，帧边界揭示并施加动画类（暂停态），
    // 下一帧再恢复动画时钟，保证首帧必为选中行裁剪带。
    this._rafReveal = requestAnimationFrame(() => {
      this._rafReveal = 0;
      if (!this.open || !this.popup) return;
      W10Popup.positionSelect(this.trigger, this.popup, this.selectedIndex);
      this.popup.style.visibility = "visible";
      this.popup.classList.add("w10-popup--unfold", "w10-popup--hold");
      this._rafRun = requestAnimationFrame(() => {
        this._rafRun = 0;
        if (this.open && this.popup) {
          this.popup.classList.remove("w10-popup--hold");
        }
      });
    });
  }

  openPopup() {
    if (this.open || this.disabled) return;
    this.options = this._readOptions();
    const selectedIndex = this.selectedIndex;
    if (
      selectedIndex >= 0 &&
      selectedIndex < this.options.length &&
      !this.options[selectedIndex].disabled
    ) {
      this.activeIndex = selectedIndex;
    } else {
      this.activeIndex = this._findFirstEnabled();
    }

    const popup = document.createElement("div");
    popup.id = this._listboxId;
    popup.className =
      "w10-select__popup w10-popup w10-select__popup--medium w10-select__popup--motion w10-flyout__surface w10-flyout__surface--acrylic";
    popup.setAttribute("role", "listbox");
    popup.setAttribute("aria-label", this._ariaLabel);
    popup.tabIndex = -1;
    popup.style.position = "fixed";
    popup.style.top = "0px";
    popup.style.left = "0px";
    popup.style.visibility = "hidden";
    // 阻止指针按下移走触发框焦点（与参考库 @pointerdown.prevent 一致）
    popup.addEventListener("pointerdown", (event) => event.preventDefault());

    const list = document.createElement("div");
    list.className = "w10-popup__body w10-select__list";
    list.appendChild(this._buildOptionsFragment());
    popup.appendChild(list);

    document.body.appendChild(popup);
    this.popup = popup;
    this.list = list;
    this.open = true;

    this.trigger.setAttribute("aria-expanded", "true");
    this._updateAriaActiveDescendant();
    this.trigger.focus({ preventScroll: true });

    W10Popup.scrollRowIntoView(
      popup,
      selectedIndex >= 0 ? selectedIndex : this.activeIndex,
    );
    this._scheduleReveal();

    document.addEventListener("pointerdown", this._onDocPointerDown, true);
    document.addEventListener("keydown", this._onDocKeyDown);
    this._cleanupViewport = W10Popup.watchViewport(popup, () => {
      if (this.open && this.popup) {
        W10Popup.positionSelect(this.trigger, this.popup, this.selectedIndex);
      }
    });
  }

  close(restoreFocus = false) {
    if (!this.open) return;
    this.open = false;
    this._cancelReveal();
    document.removeEventListener("pointerdown", this._onDocPointerDown, true);
    document.removeEventListener("keydown", this._onDocKeyDown);
    if (this._cleanupViewport) {
      this._cleanupViewport();
      this._cleanupViewport = null;
    }
    if (this.popup) {
      this.popup.remove();
      this.popup = null;
    }
    this.list = null;
    this.activeIndex = -1;
    if (this.trigger) {
      this.trigger.setAttribute("aria-expanded", "false");
      this.trigger.removeAttribute("aria-activedescendant");
      if (restoreFocus) {
        this.trigger.focus({ preventScroll: true });
      }
    }
  }

  _selectOption(index) {
    const option = this.options[index];
    if (!option || option.disabled) return;
    const changed = this.native.value !== option.value;
    this.close(true);
    if (!changed) return;
    this.native.value = option.value;
    this.native.dispatchEvent(new Event("change", { bubbles: true }));
    this.trigger.focus({ preventScroll: true });
  }

  _handleTriggerClick() {
    if (this.disabled) return;
    if (this.open) {
      this.close(true);
    } else {
      this.openPopup();
    }
  }

  _handleTriggerKeydown(event) {
    if (this.disabled) return;
    switch (event.key) {
      case "Enter":
      case " ":
      case "Spacebar":
        event.preventDefault();
        if (this.open) {
          if (this.activeIndex >= 0) {
            this._selectOption(this.activeIndex);
          } else {
            this.close(true);
          }
        } else {
          this.openPopup();
        }
        break;
      case "ArrowDown":
        event.preventDefault();
        if (this.open) this._move(1);
        else this.openPopup();
        break;
      case "ArrowUp":
        event.preventDefault();
        if (this.open) this._move(-1);
        else this.openPopup();
        break;
      case "Home":
        if (this.open) {
          event.preventDefault();
          this._first();
        }
        break;
      case "End":
        if (this.open) {
          event.preventDefault();
          this._last();
        }
        break;
      case "Tab":
        if (this.open) this.close(false);
        break;
      case "Escape":
        if (this.open) {
          event.preventDefault();
          this.close(true);
        }
        break;
      default:
        break;
    }
  }

  _handleDocPointerDown(event) {
    if (!this.open) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (this.trigger.contains(target)) return;
    if (this.popup && this.popup.contains(target)) return;
    this.close(false);
  }

  _handleDocKeyDown(event) {
    if (this.open && event.key === "Escape") {
      event.preventDefault();
      this.close(true);
    }
  }
}

window.W10Select = W10Select;

(function enhanceSelects() {
  const selectors = document.querySelectorAll("select.config-input");
  selectors.forEach((native) => {
    if (native._w10Select) return;
    const isProfile = native.id === "profile-selector";
    const instance = new W10Select(native, {
      ariaLabel: isProfile ? "当前配置" : undefined,
      placeholder: isProfile ? "请选择配置" : "请选择",
    });
    native._w10Select = instance;
    if (isProfile) {
      window.w10ProfileSelect = instance;
    }
  });
})();
