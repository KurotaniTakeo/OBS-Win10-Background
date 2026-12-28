/**
 * W10Tooltip - 原生 JS 复刻 Windows10-UI 的 W10Tooltip 行为
 * 参考：D:\MyCodes\CSS test\Windows10-UI\packages\core\src\components\W10Tooltip\W10Tooltip.vue
 * 与同目录 spec；定位复用 w10-popup.js 的 W10Popup.positionAnchored。
 *
 * 设计：
 *   - 仅承载简短标签（纯图标按钮名称、缩写全称、被截断文本）：
 *     不承载操作说明、规则限制、错误、链接或按钮；操作说明交给 .config-hint 描述文本。
 *   - 事件委托接管配置页内带 title 的元素（以及 data-w10-tooltip 显式内容），
 *     动态创建 / 动态修改 title 的元素都生效。
 *   - 首次悬停 / 聚焦时把 title 转入 data-w10-tooltip-title 并移除 title，
 *     避免与浏览器原生提示重复；后续脚本再次设置 title 时会被重新读取。
 *   - 默认 placement=top、align=start、offset=4、delay=400；
 *     可选 data-w10-tooltip-placement / delay / offset。
 *   - 悬停延时显示，键盘 focusin 立即显示，focusout 隐藏；
 *     Escape / pointerdown / 页面滚动隐藏，resize 仅重定位。
 *   - role="tooltip"，显示时维护触发器 aria-describedby，隐藏时恢复原值。
 *   - 入场 80ms、离场 750ms（由 components.css 过渡类控制），离场结束后移除节点。
 */
class W10TooltipController {
  static TRIGGER_SELECTOR =
    "[title], [data-w10-tooltip], [data-w10-tooltip-title]";
  static PLACEMENTS = ["top", "bottom", "left", "right"];
  static DEFAULT_DELAY = 400;
  static DEFAULT_OFFSET = 4;

  constructor() {
    this._initialized = false;
    this._seq = 0;
    this.current = null;
    this._pendingTimer = null;
    this._pendingAnchor = null;
    this._hoverAnchor = null;
    this._suppressFocusIn = false;
    this._suppressFocusTimer = null;
    this._observer = null;

    this._onPointerOver = (event) => this._handleHoverEnter(event);
    this._onPointerEnter = (event) => this._handleHoverEnter(event);
    this._onPointerOut = (event) => this._handleHoverLeave(event);
    this._onPointerLeave = (event) => this._handleHoverLeave(event);
    this._onFocusIn = (event) => this._handleFocusIn(event);
    this._onFocusOut = (event) => this._handleFocusOut(event);
    this._onKeyDown = (event) => {
      if (event.key === "Escape") this.hide();
    };
    this._onPointerDown = () => {
      // 鼠标点击导致的 focusin 不应把提示立刻重新弹出（键盘 focusin 仍立即显示）
      this._suppressFocusIn = true;
      if (this._suppressFocusTimer) {
        window.clearTimeout(this._suppressFocusTimer);
      }
      this._suppressFocusTimer = window.setTimeout(() => {
        this._suppressFocusTimer = null;
        this._suppressFocusIn = false;
      }, 0);
      this.hide();
    };
    this._onScroll = () => this.hide();
    this._onResize = () => {
      if (
        this.current &&
        (this.current.state === "entering" || this.current.state === "shown")
      ) {
        this._position(this.current);
      }
    };
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    // 悬停：同时监听可冒泡的 over/out 与不冒泡的 enter/leave（捕获阶段），
    // 兼容真实指针事件与脚本派发的合成事件；重复事件由 _hoverAnchor 去重。
    document.addEventListener("pointerover", this._onPointerOver, true);
    document.addEventListener("pointerout", this._onPointerOut, true);
    document.addEventListener("pointerenter", this._onPointerEnter, true);
    document.addEventListener("pointerleave", this._onPointerLeave, true);

    document.addEventListener("focusin", this._onFocusIn, true);
    document.addEventListener("focusout", this._onFocusOut, true);
    document.addEventListener("keydown", this._onKeyDown, true);
    document.addEventListener("pointerdown", this._onPointerDown, true);

    window.addEventListener("scroll", this._onScroll, true);
    window.addEventListener("resize", this._onResize);

    this._startTitleObserver();
  }

  destroy() {
    if (!this._initialized) return;
    this._initialized = false;

    document.removeEventListener("pointerover", this._onPointerOver, true);
    document.removeEventListener("pointerout", this._onPointerOut, true);
    document.removeEventListener("pointerenter", this._onPointerEnter, true);
    document.removeEventListener("pointerleave", this._onPointerLeave, true);
    document.removeEventListener("focusin", this._onFocusIn, true);
    document.removeEventListener("focusout", this._onFocusOut, true);
    document.removeEventListener("keydown", this._onKeyDown, true);
    document.removeEventListener("pointerdown", this._onPointerDown, true);

    window.removeEventListener("scroll", this._onScroll, true);
    window.removeEventListener("resize", this._onResize);

    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
    if (this._suppressFocusTimer) {
      window.clearTimeout(this._suppressFocusTimer);
      this._suppressFocusTimer = null;
    }
    this._suppressFocusIn = false;
    this._hoverAnchor = null;
    this.hideImmediately();
  }

  _startTitleObserver() {
    if (typeof MutationObserver !== "function") return;
    this._observer = new MutationObserver((records) => {
      for (const record of records) {
        const el = record.target;
        if (!(el instanceof Element) || !el.hasAttribute("title")) continue;
        const isActive = !!(this.current && this.current.anchor === el);
        const isPending = this._pendingAnchor === el;
        if (!isActive && !isPending) continue;

        const info = this._resolveTrigger(el);
        if (!isActive) continue;
        const state = this.current;
        if (!info.hasContent) {
          this.hide();
          continue;
        }
        if (state.state === "entering" || state.state === "shown") {
          state.popup.textContent = info.content;
          state.placement = info.placement;
          state.offset = info.offset;
          this._position(state);
        }
      }
    });
    this._observer.observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ["title"],
    });
  }

  _findTrigger(target) {
    let el = target;
    if (el && el.nodeType !== 1) {
      el = el.parentElement;
    }
    if (!(el instanceof Element)) return null;
    if (el.closest('[role="tooltip"]')) return null;
    const anchor = el.closest(W10TooltipController.TRIGGER_SELECTOR);
    if (!anchor) return null;
    if (anchor.closest('[role="tooltip"]')) return null;
    if (anchor === document.documentElement || anchor === document.body) {
      return null;
    }
    return anchor;
  }

  _parseNonNegative(raw, fallback) {
    if (raw === null || raw === undefined) return fallback;
    const text = String(raw).trim();
    if (text === "") return fallback;
    const value = Number(text);
    if (!Number.isFinite(value)) return fallback;
    return Math.max(0, value);
  }

  _resolveTrigger(anchor) {
    // 首次交互：把 title 转入内部属性并移除，避免浏览器原生提示同时出现
    if (anchor.hasAttribute("title")) {
      const titleValue = anchor.getAttribute("title");
      anchor.setAttribute("data-w10-tooltip-title", titleValue);
      anchor.removeAttribute("title");
    }

    const explicit = anchor.getAttribute("data-w10-tooltip");
    let content = "";
    if (explicit !== null) {
      content = explicit;
    } else {
      const saved = anchor.getAttribute("data-w10-tooltip-title");
      if (saved !== null) content = saved;
    }
    content = content.trim();

    const placementRaw = anchor.getAttribute("data-w10-tooltip-placement");
    const placement = W10TooltipController.PLACEMENTS.includes(placementRaw)
      ? placementRaw
      : "top";
    const delay = this._parseNonNegative(
      anchor.getAttribute("data-w10-tooltip-delay"),
      W10TooltipController.DEFAULT_DELAY,
    );
    const offset = this._parseNonNegative(
      anchor.getAttribute("data-w10-tooltip-offset"),
      W10TooltipController.DEFAULT_OFFSET,
    );

    return {
      anchor,
      content,
      hasContent: content.length > 0,
      placement,
      delay,
      offset,
    };
  }

  _clearPendingTimer() {
    if (this._pendingTimer !== null) {
      window.clearTimeout(this._pendingTimer);
      this._pendingTimer = null;
    }
    this._pendingAnchor = null;
  }

  _discardLeaving() {
    if (this.current && this.current.state === "leaving") {
      this._removeCurrentImmediately();
    }
  }

  _restoreAria(state) {
    if (!state || !state.ariaApplied) return;
    state.ariaApplied = false;
    const anchor = state.anchor;
    if (!anchor) return;
    if (anchor.getAttribute("aria-describedby") === state.id) {
      if (state.prevAria === null) {
        anchor.removeAttribute("aria-describedby");
      } else {
        anchor.setAttribute("aria-describedby", state.prevAria);
      }
    }
  }

  _removeCurrentImmediately() {
    const state = this.current;
    if (!state) return;
    this.current = null;
    this._restoreAria(state);
    if (state.enterRaf) {
      cancelAnimationFrame(state.enterRaf);
      state.enterRaf = 0;
    }
    if (state.enterTimer) {
      window.clearTimeout(state.enterTimer);
      state.enterTimer = null;
    }
    if (state.leaveTimer) {
      window.clearTimeout(state.leaveTimer);
      state.leaveTimer = null;
    }
    if (state.popup) {
      if (state.onEnterEnd) {
        state.popup.removeEventListener("transitionend", state.onEnterEnd);
        state.onEnterEnd = null;
      }
      if (state.onLeaveEnd) {
        state.popup.removeEventListener("transitionend", state.onLeaveEnd);
        state.onLeaveEnd = null;
      }
      state.popup.remove();
    }
  }

  _getTransitionMs(popup, fallback) {
    try {
      const raw = getComputedStyle(popup).transitionDuration || "";
      const first = raw.split(",")[0].trim();
      let ms = fallback;
      if (first.endsWith("ms")) {
        ms = Number.parseFloat(first);
      } else if (first.endsWith("s")) {
        ms = Number.parseFloat(first) * 1000;
      }
      return Number.isFinite(ms) ? Math.max(0, ms) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  _position(state) {
    if (!state || !state.anchor || !state.popup) return;
    if (!state.anchor.isConnected) {
      if (this.current === state) this._removeCurrentImmediately();
      return;
    }
    W10Popup.positionAnchored(state.anchor, state.popup, {
      placement: state.placement,
      align: "start",
      offset: state.offset,
      viewportMargin: 8,
    });
  }

  _show(info, immediate) {
    this._clearPendingTimer();
    const current = this.current;

    if (
      current &&
      current.anchor === info.anchor &&
      current.state !== "leaving"
    ) {
      // 同一触发器已显示：内容/属性变化时同步更新
      if (current.popup.textContent !== info.content) {
        current.popup.textContent = info.content;
        current.placement = info.placement;
        current.offset = info.offset;
        this._position(current);
      }
      return;
    }

    if (current) {
      if (current.state === "leaving") {
        this._removeCurrentImmediately();
      } else if (current.anchor !== info.anchor) {
        this.hide();
      }
    }

    if (immediate || info.delay <= 0) {
      this._showNow(info);
      return;
    }

    this._pendingAnchor = info.anchor;
    this._pendingTimer = window.setTimeout(() => {
      this._pendingTimer = null;
      this._pendingAnchor = null;
      const anchor = info.anchor;
      if (!anchor.isConnected) return;
      const fresh = this._resolveTrigger(anchor);
      if (!fresh.hasContent) return;
      const active = this.current;
      if (
        active &&
        active.state !== "leaving" &&
        active.anchor !== fresh.anchor
      ) {
        return;
      }
      this._showNow(fresh);
    }, info.delay);
  }

  _showNow(info) {
    this._clearPendingTimer();
    const resolved = this._resolveTrigger(info.anchor);
    if (!resolved.hasContent) {
      this.hide();
      return;
    }
    this._removeCurrentImmediately();

    const anchor = resolved.anchor;
    const id = `w10-tooltip-${++this._seq}`;
    const popup = document.createElement("div");
    popup.id = id;
    popup.className =
      "w10-tooltip__popup w10-tooltip-fade-enter-active w10-tooltip-fade-enter-from";
    popup.setAttribute("role", "tooltip");
    popup.textContent = resolved.content;
    popup.style.position = "fixed";
    popup.style.top = "0px";
    popup.style.left = "0px";

    const state = {
      anchor,
      popup,
      id,
      placement: resolved.placement,
      offset: resolved.offset,
      prevAria: anchor.getAttribute("aria-describedby"),
      ariaApplied: false,
      state: "entering",
      enterRaf: 0,
      enterTimer: null,
      leaveTimer: null,
      onEnterEnd: null,
      onLeaveEnd: null,
    };
    this.current = state;

    anchor.setAttribute("aria-describedby", id);
    state.ariaApplied = true;

    document.body.appendChild(popup);
    this._position(state);
    if (this.current !== state) return;

    state.enterRaf = requestAnimationFrame(() => {
      state.enterRaf = 0;
      if (this.current !== state) return;
      popup.classList.remove("w10-tooltip-fade-enter-from");
      state.state = "shown";

      const finishEnter = () => {
        if (state.enterTimer) {
          window.clearTimeout(state.enterTimer);
          state.enterTimer = null;
        }
        if (state.onEnterEnd) {
          popup.removeEventListener("transitionend", state.onEnterEnd);
          state.onEnterEnd = null;
        }
        if (this.current === state) {
          popup.classList.remove("w10-tooltip-fade-enter-active");
        }
      };
      state.onEnterEnd = (event) => {
        if (event.target !== popup || event.propertyName !== "opacity") return;
        finishEnter();
      };
      popup.addEventListener("transitionend", state.onEnterEnd);
      state.enterTimer = window.setTimeout(finishEnter, 120);
    });
  }

  hide() {
    this._clearPendingTimer();
    const state = this.current;
    if (!state || state.state === "leaving") return;

    this._restoreAria(state);
    state.state = "leaving";

    const popup = state.popup;
    if (state.enterRaf) {
      cancelAnimationFrame(state.enterRaf);
      state.enterRaf = 0;
    }
    if (state.enterTimer) {
      window.clearTimeout(state.enterTimer);
      state.enterTimer = null;
    }
    if (state.onEnterEnd) {
      popup.removeEventListener("transitionend", state.onEnterEnd);
      state.onEnterEnd = null;
    }

    popup.classList.remove(
      "w10-tooltip-fade-enter-active",
      "w10-tooltip-fade-enter-from",
    );
    popup.classList.add("w10-tooltip-fade-leave-active");
    // 强制刷新样式，确保 leave-to 触发 opacity 过渡
    void popup.offsetWidth;
    popup.classList.add("w10-tooltip-fade-leave-to");

    const finishLeave = () => {
      if (state.leaveTimer) {
        window.clearTimeout(state.leaveTimer);
        state.leaveTimer = null;
      }
      if (state.onLeaveEnd) {
        popup.removeEventListener("transitionend", state.onLeaveEnd);
        state.onLeaveEnd = null;
      }
      if (this.current === state) {
        this._removeCurrentImmediately();
      } else if (popup.parentNode) {
        popup.parentNode.removeChild(popup);
      }
    };
    state.onLeaveEnd = (event) => {
      if (event.target !== popup || event.propertyName !== "opacity") return;
      finishLeave();
    };
    popup.addEventListener("transitionend", state.onLeaveEnd);
    const leaveMs = this._getTransitionMs(popup, 750);
    state.leaveTimer = window.setTimeout(finishLeave, leaveMs + 80);
  }

  hideImmediately() {
    this._clearPendingTimer();
    this._removeCurrentImmediately();
  }

  _handleHoverEnter(event) {
    const anchor = this._findTrigger(event.target);
    if (!anchor) return;
    if (this._hoverAnchor === anchor) return;
    this._hoverAnchor = anchor;
    this._discardLeaving();
    const info = this._resolveTrigger(anchor);
    if (!info.hasContent) {
      this._clearPendingTimer();
      return;
    }
    this._show(info, false);
  }

  _handleHoverLeave(event) {
    const anchor =
      this._findTrigger(event.target) ||
      (this._hoverAnchor && event.target instanceof Node
        ? this._hoverAnchor
        : null);
    if (!anchor) return;
    if (this._hoverAnchor && this._hoverAnchor !== anchor) return;

    const related = event.relatedTarget;
    if (related instanceof Node && anchor.contains(related)) return;

    if (this._hoverAnchor === anchor) this._hoverAnchor = null;
    if (this._pendingAnchor === anchor) this._clearPendingTimer();
    if (this.current && this.current.anchor === anchor) this.hide();
  }

  _handleFocusIn(event) {
    if (this._suppressFocusIn) return;
    const anchor = this._findTrigger(event.target);
    if (!anchor) return;
    this._discardLeaving();
    const info = this._resolveTrigger(anchor);
    if (!info.hasContent) {
      const current = this.current;
      if (current && current.anchor !== anchor) this.hide();
      return;
    }
    this._show(info, true);
  }

  _handleFocusOut(event) {
    const anchor = this._findTrigger(event.target);
    if (!anchor) return;
    const related = event.relatedTarget;
    if (related instanceof Node && anchor.contains(related)) return;
    if (this._pendingAnchor === anchor) this._clearPendingTimer();
    if (this.current && this.current.anchor === anchor) this.hide();
  }
}

const w10TooltipController = new W10TooltipController();
if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    () => w10TooltipController.init(),
    { once: true },
  );
} else {
  w10TooltipController.init();
}

window.W10Tooltip = {
  controller: w10TooltipController,
  init: () => w10TooltipController.init(),
  destroy: () => w10TooltipController.destroy(),
  hide: () => w10TooltipController.hideImmediately(),
  hideImmediate: () => w10TooltipController.hideImmediately(),
  dismiss: () => w10TooltipController.hide(),
  reposition: () => {
    if (w10TooltipController.current) {
      w10TooltipController._position(w10TooltipController.current);
    }
  },
  isVisible: () =>
    !!(
      w10TooltipController.current &&
      w10TooltipController.current.state !== "leaving"
    ),
  getActiveElement: () =>
    w10TooltipController.current
      ? w10TooltipController.current.anchor
      : null,
};
