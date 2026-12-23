/**
 * W10Popup - 浮层定位与视口协调（原生 JS 移植）
 * 参考 Windows10-UI：
 *   packages/core/src/composables/useAnchoredPosition.ts
 *   packages/core/src/composables/usePopup.ts
 * 只保留必要部分：视口内定位 / 翻转 / 钳制、展开动画 CSS 变量、
 * 视口滚动与缩放重定位。供自定义下拉与图标选择器复用。
 */
const W10Popup = (() => {
  const DEFAULT_OFFSET = 4;
  const DEFAULT_MARGIN = 8;

  function clampAxis(value, size, viewport, margin) {
    const max = Math.max(margin, viewport - size - margin);
    return Math.min(Math.max(value, margin), max);
  }

  function measurePopup(popupEl, horizontal) {
    const outer = popupEl.getBoundingClientRect();
    const body = popupEl.querySelector(".w10-popup__body");
    // 无 .w10-popup__body 的浮层（如 W10Tooltip）outer 已包含边框，不能重复计入
    const inner = (body || popupEl).getBoundingClientRect();
    return {
      width: horizontal ? (body ? inner.width + popupEl.clientLeft * 2 : outer.width) : outer.width,
      height: horizontal ? outer.height : (body ? inner.height + popupEl.clientTop * 2 : outer.height),
    };
  }

  function applyStyle(el, styles) {
    Object.keys(styles).forEach((key) => {
      if (key.startsWith("--")) {
        el.style.setProperty(key, styles[key]);
      } else {
        el.style[key] = styles[key];
      }
    });
  }

  /**
   * 锚点定位（对应 useAnchoredPosition）
   * 不修改 visibility，由调用方在揭示帧控制，避免首帧闪烁。
   */
  function positionAnchored(anchorEl, popupEl, options = {}) {
    if (!anchorEl || !popupEl) return null;
    const {
      placement = "bottom",
      align = "start",
      offset = DEFAULT_OFFSET,
      matchWidth = false,
      viewportMargin = DEFAULT_MARGIN,
    } = options;

    const anchorRect = anchorEl.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const horizontal = placement === "left" || placement === "right";
    const size = measurePopup(popupEl, horizontal);
    const width = matchWidth ? anchorRect.width : size.width;
    const height = size.height;

    let resolved = placement;
    let main;
    if (horizontal) {
      const fits =
        placement === "left"
          ? anchorRect.left - offset - width >= viewportMargin
          : anchorRect.right + offset + width <= viewportWidth - viewportMargin;
      if (!fits) resolved = placement === "left" ? "right" : "left";
      main =
        resolved === "left"
          ? anchorRect.left - offset - width
          : anchorRect.right + offset;
    } else {
      const fits =
        placement === "top"
          ? anchorRect.top - offset - height >= viewportMargin
          : anchorRect.bottom + offset + height <= viewportHeight - viewportMargin;
      if (!fits) resolved = placement === "top" ? "bottom" : "top";
      main =
        resolved === "top"
          ? anchorRect.top - offset - height
          : anchorRect.bottom + offset;
    }

    let crossStart;
    if (align === "start") {
      crossStart = horizontal ? anchorRect.top : anchorRect.left;
    } else if (align === "end") {
      crossStart = horizontal
        ? anchorRect.bottom - height
        : anchorRect.right - width;
    } else {
      crossStart = horizontal
        ? anchorRect.top + anchorRect.height / 2 - height / 2
        : anchorRect.left + anchorRect.width / 2 - width / 2;
    }

    const top = horizontal
      ? clampAxis(crossStart, height, viewportHeight, viewportMargin)
      : clampAxis(main, height, viewportHeight, viewportMargin);
    const left = horizontal
      ? clampAxis(main, width, viewportWidth, viewportMargin)
      : clampAxis(crossStart, width, viewportWidth, viewportMargin);

    // 展开动画几何（与参考库 useAnchoredPosition 一致，micro = --w10-space-2 = 8px）
    const micro = 8;
    let fromTop = top;
    let fromLeft = left;
    let fromWidth = width;
    let fromHeight = height;
    let bodyFromX = "0px";
    let bodyFromY = "0px";
    if (resolved === "bottom") {
      fromHeight = 0;
      bodyFromY = `-${micro}px`;
    } else if (resolved === "top") {
      fromTop = top + height;
      fromHeight = 0;
      bodyFromY = `${-height + micro}px`;
    } else if (resolved === "left") {
      fromLeft = left + width;
      fromWidth = 0;
      bodyFromX = `${-width + micro}px`;
    } else {
      fromWidth = 0;
      bodyFromX = `-${micro}px`;
    }

    const availableWidth = Math.max(0, viewportWidth - viewportMargin * 2);
    const availableHeight = Math.max(0, viewportHeight - viewportMargin * 2);
    const styles = {
      position: "fixed",
      top: `${top}px`,
      left: `${left}px`,
      maxHeight: `${availableHeight}px`,
      "--w10-popup-max-height": `${availableHeight}px`,
      "--w10-popup-from-top": `${fromTop}px`,
      "--w10-popup-from-left": `${fromLeft}px`,
      "--w10-popup-from-width": `${fromWidth}px`,
      "--w10-popup-from-height": `${fromHeight}px`,
      "--w10-popup-to-top": `${top}px`,
      "--w10-popup-to-left": `${left}px`,
      "--w10-popup-to-width": `${width}px`,
      "--w10-popup-to-height": `${height}px`,
      "--w10-popup-body-from-x": bodyFromX,
      "--w10-popup-body-from-y": bodyFromY,
    };
    if (matchWidth) styles.width = `${anchorRect.width}px`;
    if (width > availableWidth) styles.maxWidth = `${availableWidth}px`;
    applyStyle(popupEl, styles);
    return { top, left, width, height, resolvedPlacement: resolved };
  }

  /**
   * 下拉选择浮层定位（对应 usePopup selected 模式）
   * 让选中行中心对齐控件中心，并输出 clip-path 展开裁剪线。
   */
  function positionSelect(anchorEl, popupEl, selectedIndex, options = {}) {
    if (!anchorEl || !popupEl) return null;
    const rect = anchorEl.getBoundingClientRect();
    const outerRect = popupEl.getBoundingClientRect();
    const bodyEl = popupEl.querySelector(".w10-popup__body");
    const innerRect = (bodyEl || popupEl).getBoundingClientRect();
    const popupRect = {
      top: innerRect.top,
      width: outerRect.width,
      height: innerRect.height + popupEl.clientTop * 2,
    };

    let gap = options.offset;
    if (gap === undefined) {
      const raw = getComputedStyle(document.documentElement).getPropertyValue("--w10-space-1");
      const parsed = Number.parseFloat(raw);
      gap = Number.isNaN(parsed) ? DEFAULT_OFFSET : parsed;
    }

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    let top;
    let originTop = 0;
    let originBottom = outerRect.height;
    const rows = popupEl.querySelectorAll('[role="option"]');
    const row = selectedIndex >= 0 ? rows[selectedIndex] : undefined;

    if (row) {
      const rowRect = row.getBoundingClientRect();
      // 行偏移取滚动后的实际值，选中行中心始终对齐控件中心
      const within = rowRect.top - popupRect.top;
      top = rect.top + rect.height / 2 - within - rowRect.height / 2;
      const outerWithin = rowRect.top - outerRect.top;
      originTop = Math.max(0, outerWithin);
      originBottom = Math.max(0, outerRect.height - outerWithin - rowRect.height);
    } else {
      top = rect.bottom + gap;
    }
    top = Math.min(Math.max(top, 0), Math.max(0, viewportHeight - popupRect.height));
    const left = Math.min(
      Math.max(rect.left, 0),
      Math.max(0, viewportWidth - popupRect.width),
    );

    applyStyle(popupEl, {
      position: "fixed",
      top: `${top}px`,
      left: `${left}px`,
      minWidth: `${rect.width}px`,
      maxWidth: `${viewportWidth}px`,
      maxHeight: `${viewportHeight}px`,
      "--w10-popup-max-height": `${viewportHeight}px`,
      "--w10-popup-origin-top": `${originTop}px`,
      "--w10-popup-origin-bottom": `${originBottom}px`,
    });
    return { top, left, width: popupRect.width, height: popupRect.height };
  }

  function scrollRowIntoView(popupEl, index) {
    if (!popupEl || index < 0) return;
    const row = popupEl.querySelectorAll('[role="option"]')[index];
    if (!row) return;
    const scrollEl = popupEl.querySelector(".w10-popup__body") || popupEl;
    const rowRect = row.getBoundingClientRect();
    const rowTop = rowRect.top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop;
    const rowBottom = rowTop + rowRect.height;
    const viewTop = scrollEl.scrollTop;
    const viewBottom = viewTop + scrollEl.clientHeight;
    if (rowBottom > viewBottom) {
      scrollEl.scrollTop = rowBottom - viewBottom;
    } else if (rowTop < viewTop) {
      scrollEl.scrollTop = rowTop;
    }
  }

  /**
   * 监听窗口滚动/缩放并重定位（对应 usePopup.handleViewportChange）
   * 忽略浮层内部列表滚动，避免滚动选项时浮层跟着跳动；
   * 入场动画进行中把重定位推迟到动画结束。
   */
  function watchViewport(popupEl, reposition, options = {}) {
    const { ignoreInside = true } = options;
    let deferred = false;

    const run = () => {
      if (!popupEl.isConnected) return;
      if (typeof popupEl.getAnimations === "function") {
        const animations = popupEl.getAnimations();
        if (animations.length > 0) {
          if (!deferred) {
            deferred = true;
            Promise.all(animations.map((animation) => animation.finished))
              .then(() => {
                deferred = false;
                if (popupEl.isConnected) reposition();
              })
              .catch(() => {
                deferred = false;
              });
          }
          return;
        }
      }
      reposition();
    };

    const onScroll = (event) => {
      if (
        ignoreInside &&
        event.target instanceof Node &&
        popupEl.contains(event.target)
      ) {
        return;
      }
      run();
    };

    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", run);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", run);
    };
  }

  return {
    positionAnchored,
    positionSelect,
    scrollRowIntoView,
    watchViewport,
  };
})();
