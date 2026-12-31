/**
 * 场景页小组件：Todolist 与 Now Playing
 * 仅负责展示；数据来自当前配置档案与本地 Now Playing 服务。
 */
(function (global) {
  "use strict";

  var log = global.ObsLog.scope("scene-widgets");
  var utils = global.WidgetUtils;
  if (!utils) {
    log.warn("WidgetUtils 未加载，场景小组件不可用");
    return;
  }

  var widgetConfig = utils.createDefaultWidgets();
  var todoSignature = "";
  var nowPlayingSignature = "";
  var statusCardsSignature = "";
  var oopzSignature = "";
  var initialized = false;
  var isPreview = false;
  var SC_OOPZ_MUTE_CARD_ID = "__oopz_mute_link__";
  var OP_EXIT_DELAY_MS = 260;
  var OP_ENTER_CLEANUP_MS = 320;
  var OOPZ_STACK_GAP = 8;

  var els = {};
  // 保持退场清理、形态切换和 CSS 过渡同步。
  var slowMs = parseFloat(getComputedStyle(document.documentElement)
    .getPropertyValue("--w10-motion-duration-slow")) || 350;
  var TODO_REORDER_DELAY_MS = slowMs + 110;
  var TODO_HIDE_EXIT_DELAY_MS = TODO_REORDER_DELAY_MS;
  var TODO_HIDE_EXIT_DURATION_MS = slowMs;
  var TODO_CONFETTI_DELAY_MS = 320;
  var TODO_CONFETTI_DURATION_MS = 3200;
  var NP_MORPH_DURATION_MS = slowMs;
  var NP_FLYOUT_ANIMATION_MS = slowMs;
  var NP_FLYOUT_SETTLE_MS = 80;
  var NP_POPUP_REVEAL_MS = NP_FLYOUT_ANIMATION_MS + NP_FLYOUT_SETTLE_MS;
  var NP_TITLE_RETURN_MS = slowMs;
  var SC_ANIMATION_MS = slowMs;
  var SC_SETTLE_MS = 80;
  var SC_EXIT_DELAY_MS = SC_ANIMATION_MS + SC_SETTLE_MS;
  var NP_SCROLL_START_HOLD_MS = 800;
  var NP_SCROLL_PRESETS = {
    calm: {
      speed: 36,
      minScroll: 2200,
      minDuration: 5600,
      travel: 0.4,
    },
    standard: {
      speed: 60,
      minScroll: 1400,
      minDuration: 3200,
      travel: 0.46,
    },
    brisk: {
      speed: 78,
      minScroll: 1200,
      minDuration: 2600,
      travel: 0.52,
    },
  };
  var NP_EXPANDED_SCROLL_TRAVEL = 0.8;
  var NP_EXPANDED_SCROLL_PRESETS = {
    calm: {
      speed: NP_SCROLL_PRESETS.calm.speed,
      minDuration: 2600,
    },
    standard: {
      speed: NP_SCROLL_PRESETS.standard.speed,
      minDuration: 2000,
    },
    brisk: {
      speed: NP_SCROLL_PRESETS.brisk.speed,
      minDuration: 1800,
    },
  };
  var sc = {
    initialized: false,
    order: [],
    nodes: {},
  };

  var op = {
    config: utils.createDefaultOopzWidget(),
    state: null,
    panel: {
      nodes: {},
      order: [],
      initialized: false,
    },
    toasts: [],
    toastSeq: 0,
    lastSpokeAt: {},
    selfMuted: false,
    selfAmbiguous: false,
    idleTimer: null,
    layoutFrame: null,
  };

  var todo = {
    pageIndex: 0,
    pageCount: 1,
    pageTimer: null,
    layoutTimer: null,
    hideTimer: null,
    leaveTimer: null,
    confettiDelayTimer: null,
    previousDone: null,
    allDone: false,
    hasSnapshot: false,
    confetti: null,
  };

  var np = {
    config: utils.createDefaultNowPlayingWidget(),
    streamConnected: false,
    pollTimer: null,
    collapseTimer: null,
    marqueeTimer: null,
    pauseTimer: null,
    pauseStartedAt: 0,
    flyoutRetreatTimer: null,
    popupUnfoldTimer: null,
    marqueeVersion: 0,
    marqueeMode: null,
    demoExpireTimer: null,
    lastState: null,
    liveState: null,
    pendingState: null,
    activeTrackId: null,
    activeArtworkUrl: null,
    initialized: false,
    expanded: false,
    pauseHidden: false,
    flyoutPhase: "hidden",
    demoActive: false,
    demoUntil: 0,
    demoCounter: 0,
  };

  function getApiBase() {
    if (global.location && /^https?:$/.test(global.location.protocol)) {
      return global.location.origin;
    }
    return "http://localhost:18080";
  }

  function clearElement(element) {
    while (element && element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function ensureDom() {
    if (els.layer) return;
    var layer = document.getElementById("widget-layer");
    if (!layer) return;
    els.layer = layer;
    layer.innerHTML =
      '<div class="scene-widget tw-widget" id="widget-todo" hidden>' +
      '  <section class="tw-card" id="tw-card">' +
      '    <div class="tw-accent" aria-hidden="true"></div>' +
      '    <header class="tw-header" id="tw-header">' +
      '      <span class="tw-title" id="tw-title"></span>' +
      '      <span class="tw-progress" id="tw-progress"></span>' +
      "    </header>" +
      '    <ul class="tw-list" id="tw-list"></ul>' +
      '    <footer class="tw-footer" id="tw-footer" hidden>' +
      '      <span class="tw-page" id="tw-page"></span>' +
      "    </footer>" +
      "  </section>" +
      "</div>" +
      '<div class="scene-widget np-widget" id="widget-now-playing" hidden>' +
      '  <div class="np-shell" id="np-shell">' +
      '    <section class="np-surface" id="np-surface" aria-hidden="true">' +
      '      <div class="np-artwork" id="np-artwork">' +
      '        <img class="np-artwork-img" id="np-artwork-img" alt="" />' +
      '        <span class="np-artwork-fallback" id="np-artwork-fallback">&#xE90B;</span>' +
      "      </div>" +
      '      <div class="np-body">' +
      '        <div class="np-info">' +
      '          <div class="np-title-viewport">' +
      '            <div class="np-title-track" id="np-title-track">' +
      '              <span class="np-title" id="np-title"></span>' +
      "            </div>" +
      "          </div>" +
      '          <div class="np-artist" id="np-artist"></div>' +
      "        </div>" +
      "      </div>" +
      '      <div class="np-controls" id="np-controls">' +
      '        <span class="np-control np-control--prev" id="np-control-prev">' +
      '          <svg class="np-control-ring" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11.1"/></svg>' +
      '          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="6" width="2.5" height="12" rx="0.6"/><path d="M19.2 6.3v11.4a.7.7 0 0 1-1.08.59L9.36 12.59a.7.7 0 0 1 0-1.18l8.76-5.7a.7.7 0 0 1 1.08.59Z"/></svg>' +
      "        </span>" +
      '        <span class="np-control np-control--primary" id="np-play-icon">' +
      '          <svg class="np-control-ring" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11.1"/></svg>' +
      '          <svg class="np-icon-play" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.6v12.8a.75.75 0 0 0 1.14.64l10.1-6.4a.75.75 0 0 0 0-1.28L9.14 4.96A.75.75 0 0 0 8 5.6Z"/></svg>' +
      '          <svg class="np-icon-pause" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="7.5" y="5.5" width="3.4" height="13" rx="0.8"/><rect x="13.1" y="5.5" width="3.4" height="13" rx="0.8"/></svg>' +
      "        </span>" +
      '        <span class="np-control np-control--next" id="np-control-next">' +
      '          <svg class="np-control-ring" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11.1"/></svg>' +
      '          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="16.5" y="6" width="2.5" height="12" rx="0.6"/><path d="M4.8 6.3v11.4a.7.7 0 0 0 1.08.59l8.76-5.7a.7.7 0 0 0 0-1.18L5.88 5.71A.7.7 0 0 0 4.8 6.3Z"/></svg>' +
      "        </span>" +
      "      </div>" +
      "    </section>" +
      "  </div>" +
      "</div>" +
      '<div class="scene-widget op-widget" id="widget-oopz" hidden>' +
      '  <div class="op-panel" id="op-panel"></div>' +
      "</div>" +
      '<div class="scene-widget op-toast-widget" id="widget-oopz-toasts" hidden>' +
      '  <div class="op-toast-list" id="op-toast-list"></div>' +
      "</div>" +
      '<div class="scene-widget sc-widget" id="widget-status-cards" hidden>' +
      '  <div class="sc-row" id="sc-row"></div>' +
      "</div>" +
      '<canvas class="tw-confetti" id="tw-confetti" aria-hidden="true"></canvas>';

    els.todo = document.getElementById("widget-todo");
    els.twCard = document.getElementById("tw-card");
    els.twConfetti = document.getElementById("tw-confetti");
    els.twHeader = document.getElementById("tw-header");
    els.twTitle = document.getElementById("tw-title");
    els.twProgress = document.getElementById("tw-progress");
    els.twList = document.getElementById("tw-list");
    els.twFooter = document.getElementById("tw-footer");
    els.twPage = document.getElementById("tw-page");

    els.np = document.getElementById("widget-now-playing");
    els.npShell = document.getElementById("np-shell");
    els.npSurface = document.getElementById("np-surface");
    els.npArtworkImg = document.getElementById("np-artwork-img");
    els.npArtworkFallback = document.getElementById("np-artwork-fallback");
    els.npPlayIcon = document.getElementById("np-play-icon");
    els.npTitleTrack = document.getElementById("np-title-track");
    els.npTitle = document.getElementById("np-title");
    els.npArtist = document.getElementById("np-artist");
    els.npControls = document.getElementById("np-controls");
    els.npControlPrev = document.getElementById("np-control-prev");
    els.npControlNext = document.getElementById("np-control-next");

    els.oopz = document.getElementById("widget-oopz");
    els.opPanel = document.getElementById("op-panel");
    els.oopzToasts = document.getElementById("widget-oopz-toasts");
    els.opToastList = document.getElementById("op-toast-list");

    els.statusCards = document.getElementById("widget-status-cards");
    els.scRow = document.getElementById("sc-row");
  }

  function applyWidgetPlacement(element, config) {
    if (!element) return;
    var opacity = Math.min(100, Math.max(0, Number(config.backgroundOpacity)));
    if (!isFinite(opacity)) opacity = 100;
    var alpha = opacity / 100;
    element.dataset.anchor = config.anchor;
    element.style.setProperty("--widget-margin-x", config.marginX + "px");
    element.style.setProperty("--widget-margin-y", config.marginY + "px");
    element.style.setProperty("--widget-scale", String(config.scale));
    element.style.setProperty("--widget-bg-opacity", alpha.toFixed(2));
    element.style.setProperty(
      "--widget-shadow-opacity",
      (alpha * 0.45).toFixed(3),
    );
  }

  function applyNowPlayingPlacement(element, config) {
    if (!element || !config) return;
    applyWidgetPlacement(element, config);
    var miniOpacity = Math.min(100, Math.max(0, Number(config.backgroundOpacity)));
    var expandedOpacity = Math.min(
      100,
      Math.max(0, Number(config.expandedBackgroundOpacity)),
    );
    if (!isFinite(miniOpacity)) miniOpacity = 100;
    if (!isFinite(expandedOpacity)) expandedOpacity = miniOpacity;
    element.style.setProperty(
      "--np-bg-opacity-mini",
      (miniOpacity / 100).toFixed(2),
    );
    element.style.setProperty(
      "--np-bg-opacity-expanded",
      (expandedOpacity / 100).toFixed(2),
    );
    element.style.setProperty(
      "--np-artwork-opacity-mini",
      (miniOpacity / 100).toFixed(2),
    );
    element.style.setProperty(
      "--np-shadow-opacity-mini",
      ((miniOpacity / 100) * 0.45).toFixed(3),
    );
    element.style.setProperty(
      "--np-shadow-opacity-expanded",
      ((expandedOpacity / 100) * 0.45).toFixed(3),
    );
  }

  /* ---------------- Todolist ---------------- */

  function clearTodoPageTimer() {
    if (todo.pageTimer) {
      clearInterval(todo.pageTimer);
      todo.pageTimer = null;
    }
  }

  function clearTodoLayoutTimer() {
    if (todo.layoutTimer) {
      clearTimeout(todo.layoutTimer);
      todo.layoutTimer = null;
    }
  }

  function clearTodoHideTimers() {
    if (todo.hideTimer) {
      clearTimeout(todo.hideTimer);
      todo.hideTimer = null;
    }
    if (todo.leaveTimer) {
      clearTimeout(todo.leaveTimer);
      todo.leaveTimer = null;
    }
  }

  function clearTodoConfettiDelay() {
    if (todo.confettiDelayTimer) {
      clearTimeout(todo.confettiDelayTimer);
      todo.confettiDelayTimer = null;
    }
  }

  function prefersReducedMotion() {
    if (typeof global.matchMedia !== "function") return false;
    try {
      return global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (error) {
      return false;
    }
  }

  function stopTodoConfetti() {
    var state = todo.confetti;
    if (!state) return;
    todo.confetti = null;
    if (state.raf && typeof global.cancelAnimationFrame === "function") {
      global.cancelAnimationFrame(state.raf);
    }
    var canvas = state.canvas || els.twConfetti;
    if (!canvas) return;
    if (state.ctx) {
      try {
        state.ctx.save();
        state.ctx.setTransform(1, 0, 0, 1, 0, 0);
        state.ctx.clearRect(0, 0, canvas.width || 1, canvas.height || 1);
        state.ctx.restore();
      } catch (error) {
        // ignore
      }
    }
    canvas.classList.remove("is-active");
  }

  function getTodoVisibleItems(allItems, config, applySort, keepDoneIds) {
    var items;
    if (config.showCompleted === "hide") {
      items = allItems.filter(function (item) {
        return !item.done || (keepDoneIds && keepDoneIds[item.id]);
      });
    } else {
      items = allItems.slice();
    }
    if (applySort && config.completedToBottom !== false) {
      var pending = [];
      var done = [];
      items.forEach(function (item) {
        if (item.done) done.push(item);
        else pending.push(item);
      });
      items = pending.concat(done);
    }
    return items;
  }

  function markTodoLeaving(leavingIds) {
    if (!els.twList || !leavingIds) return;
    var nodes = els.twList.querySelectorAll(".tw-item[data-id]");
    Array.prototype.forEach.call(nodes, function (node) {
      var id = node.getAttribute("data-id");
      if (!Object.prototype.hasOwnProperty.call(leavingIds, id)) return;
      node.style.maxHeight = node.offsetHeight + "px";
      node.style.marginBottom = global.getComputedStyle(node).marginBottom;
      void node.offsetHeight;
      node.classList.add("is-leaving");
      void node.offsetHeight;
      node.style.maxHeight = "0px";
      node.style.marginBottom = "0px";
    });
  }

  function getTodoConfettiPalette() {
    var theme = "";
    try {
      theme = global
        .getComputedStyle(els.twCard)
        .getPropertyValue("--theme-color")
        .trim();
    } catch (error) {
      theme = "";
    }
    if (!/^#[0-9a-f]{3,8}$/i.test(theme) && !/^rgba?\(/i.test(theme)) {
      theme = "#006eca";
    }
    return [theme, "#ffd166", "#06d6a0", "#ef476f", "#4cc9f0", "#ffffff"];
  }

  function scheduleTodoConfetti() {
    clearTodoConfettiDelay();
    todo.confettiDelayTimer = setTimeout(function () {
      todo.confettiDelayTimer = null;
      if (!widgetConfig.todo.enabled || widgetConfig.todo.confetti === false) {
        return;
      }
      launchTodoConfetti();
    }, TODO_CONFETTI_DELAY_MS);
  }

  function launchTodoConfetti() {
    if (!els.twConfetti || !els.twCard || prefersReducedMotion()) return;
    stopTodoConfetti();
    var canvas = els.twConfetti;
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;

    canvas.classList.add("is-active");
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    if (!width || !height) {
      canvas.classList.remove("is-active");
      return;
    }

    var rect = canvas.getBoundingClientRect();
    var cardRect = els.twCard.getBoundingClientRect();
    var scaleX = rect.width > 0 ? rect.width / width : 1;
    var scaleY = rect.height > 0 ? rect.height / height : 1;
    var dpr = Math.min(2, Math.max(1, global.devicePixelRatio || 1));
    canvas.width = Math.max(1, Math.round(width * scaleX * dpr));
    canvas.height = Math.max(1, Math.round(height * scaleY * dpr));
    ctx.setTransform(scaleX * dpr, 0, 0, scaleY * dpr, 0, 0);

    var palette = getTodoConfettiPalette();
    var cardLeft = (cardRect.left - rect.left) / scaleX;
    var cardTop = (cardRect.top - rect.top) / scaleY;
    var cardWidth = cardRect.width / scaleX;
    var cardHeight = cardRect.height / scaleY;
    var unit = Math.max(0.55, cardWidth / 420);
    var edgeFade = 72 * unit;
    var launchY = cardTop + cardHeight - 8 * unit;
    var bursts = [
      {
        at: 0,
        count: 26,
        x: cardLeft + cardWidth * 0.12,
        y: launchY,
        vxMin: 30 * unit,
        vxMax: 220 * unit,
        vyMin: -520 * unit,
        vyMax: -340 * unit,
      },
      {
        at: 0,
        count: 26,
        x: cardLeft + cardWidth * 0.88,
        y: launchY,
        vxMin: -220 * unit,
        vxMax: -30 * unit,
        vyMin: -520 * unit,
        vyMax: -340 * unit,
      },
      {
        at: 150,
        count: 22,
        x: cardLeft + cardWidth * 0.5,
        y: launchY + 4 * unit,
        vxMin: -190 * unit,
        vxMax: 190 * unit,
        vyMin: -640 * unit,
        vyMax: -420 * unit,
      },
    ];

    var pieces = [];
    var nextBurst = 0;
    var startTime = 0;
    var lastTime = 0;
    var state = { raf: 0, canvas: canvas, ctx: ctx };
    todo.confetti = state;

    function edgeAlpha(x, y) {
      var dx = Math.min(x, width - x);
      var dy = Math.min(y, height - y);
      var distance = Math.min(dx, dy);
      var t = Math.max(0, Math.min(1, distance / edgeFade));
      return t * t * (3 - 2 * t);
    }

    function spawnBurst(burst) {
      for (var i = 0; i < burst.count; i++) {
        var circle = Math.random() < 0.16;
        var pieceWidth = (4 + Math.random() * 4) * unit;
        var pieceHeight = circle
          ? pieceWidth
          : (8 + Math.random() * 8) * unit;
        pieces.push({
          x: burst.x + (Math.random() - 0.5) * 18 * unit,
          y: burst.y + (Math.random() - 0.5) * 10 * unit,
          vx: burst.vxMin + Math.random() * (burst.vxMax - burst.vxMin),
          vy: burst.vyMin + Math.random() * (burst.vyMax - burst.vyMin),
          w: pieceWidth,
          h: pieceHeight,
          circle: circle,
          color: palette[Math.floor(Math.random() * palette.length)],
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 10,
          sway: (10 + Math.random() * 26) * unit,
          phase: Math.random() * Math.PI * 2,
          flipPhase: Math.random() * Math.PI * 2,
          flipSpeed: 4 + Math.random() * 4,
          life: 0,
          ttl: 1.65 + Math.random() * 0.85,
        });
      }
    }

    function frame(now) {
      if (todo.confetti !== state) return;
      if (!startTime) {
        startTime = now;
        lastTime = now;
      }
      var elapsed = now - startTime;
      var dt = Math.min(0.033, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      while (nextBurst < bursts.length && elapsed >= bursts[nextBurst].at) {
        spawnBurst(bursts[nextBurst]);
        nextBurst += 1;
      }

      ctx.clearRect(0, 0, width, height);
      var gravity = 720 * unit;
      for (var i = pieces.length - 1; i >= 0; i--) {
        var p = pieces[i];
        p.life += dt;
        if (p.life >= p.ttl) {
          pieces.splice(i, 1);
          continue;
        }
        p.vy += gravity * dt;
        p.vx *= 0.994;
        p.x +=
          (p.vx + Math.sin(p.phase + p.life * 5.2) * p.sway) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (
          p.x < -30 * unit ||
          p.x > width + 30 * unit ||
          p.y < -40 * unit ||
          p.y > height + 30 * unit
        ) {
          pieces.splice(i, 1);
          continue;
        }
        var remaining = p.ttl - p.life;
        var lifeAlpha =
          remaining < 0.42
            ? Math.max(0, remaining / 0.42)
            : Math.min(1, p.life / 0.06);
        var alpha = lifeAlpha * edgeAlpha(p.x, p.y);
        if (alpha <= 0.003) continue;
        var flutter =
          0.68 +
          0.32 * Math.abs(Math.sin(p.flipPhase + p.life * p.flipSpeed));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(flutter, 1);
        if (p.circle) {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.globalAlpha = alpha * 0.28;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * 0.3);
        }
        ctx.restore();
      }

      if (
        (nextBurst < bursts.length || pieces.length > 0) &&
        elapsed < TODO_CONFETTI_DURATION_MS
      ) {
        state.raf = global.requestAnimationFrame(frame);
      } else {
        stopTodoConfetti();
      }
    }

    state.raf = global.requestAnimationFrame(frame);
  }

  function renderTodo(options) {
    if (!els.todo) return;
    var opts = options || {};
    var reason = opts.reason || "config";
    var config = widgetConfig.todo;
    els.todo.hidden = !config.enabled;
    applyWidgetPlacement(els.todo, config);
    if (!config.enabled) {
      clearTodoPageTimer();
      clearTodoLayoutTimer();
      clearTodoHideTimers();
      clearTodoConfettiDelay();
      stopTodoConfetti();
      todo.hasSnapshot = false;
      todo.previousDone = null;
      todo.allDone = false;
      return;
    }

    if (reason === "config") {
      clearTodoLayoutTimer();
      clearTodoHideTimers();
      clearTodoConfettiDelay();
    }
    if (!config.confetti) {
      clearTodoConfettiDelay();
      stopTodoConfetti();
    }

    var previousTops = null;
    if (reason === "layout") {
      previousTops = {};
      var oldNodes = els.twList.querySelectorAll(".tw-item[data-id]");
      Array.prototype.forEach.call(oldNodes, function (node) {
        previousTops[node.getAttribute("data-id")] = node.offsetTop;
      });
    }

    var allItems = config.items.filter(function (item) {
      return item && typeof item.text === "string" && item.text.trim();
    });
    var doneCount = allItems.filter(function (item) {
      return item.done;
    }).length;
    var allDone = allItems.length > 0 && doneCount === allItems.length;

    var newlyDone = {};
    var newlyUndone = {};
    if (reason === "config" && todo.hasSnapshot && todo.previousDone) {
      allItems.forEach(function (item) {
        if (
          !Object.prototype.hasOwnProperty.call(todo.previousDone, item.id)
        ) {
          return;
        }
        var previousDone = todo.previousDone[item.id];
        if (!previousDone && item.done) newlyDone[item.id] = true;
        if (previousDone && !item.done) newlyUndone[item.id] = true;
      });
    }

    var hasNewDone = Object.keys(newlyDone).length > 0;
    var reducedMotion = prefersReducedMotion();
    var canReorder =
      config.completedToBottom !== false && config.showCompleted !== "hide";
    var deferSort =
      reason === "config" && hasNewDone && canReorder && !reducedMotion;
    var hideTransition =
      reason === "config" &&
      config.showCompleted === "hide" &&
      hasNewDone &&
      !reducedMotion;
    var shouldCelebrate =
      reason === "config" &&
      todo.hasSnapshot &&
      !todo.allDone &&
      allDone &&
      config.confetti !== false &&
      !reducedMotion;

    var visibleItems = getTodoVisibleItems(
      allItems,
      config,
      !deferSort && !hideTransition,
      hideTransition ? newlyDone : null,
    );
    var maxVisible = config.maxVisible;
    var pageCount = Math.max(1, Math.ceil(visibleItems.length / maxVisible));
    if (todo.pageCount !== pageCount) {
      todo.pageIndex = 0;
      todo.pageCount = pageCount;
    }
    todo.pageIndex = Math.min(todo.pageIndex, pageCount - 1);

    var titleText = String(config.title || "").trim();
    var hasHeader = !!titleText || config.showProgress;
    els.twHeader.hidden = !hasHeader;
    els.twTitle.textContent = titleText;
    els.twTitle.hidden = !titleText;
    els.twProgress.hidden = !config.showProgress;
    els.twProgress.textContent =
      allItems.length > 0
        ? doneCount + " / " + allItems.length + (allDone ? " · 全部完成" : "")
        : "";
    els.twProgress.classList.toggle("is-complete", allDone);
    if (els.twCard) els.twCard.classList.toggle("is-all-done", allDone);

    clearElement(els.twList);
    var start = todo.pageIndex * maxVisible;
    var pageItems = visibleItems.slice(start, start + maxVisible);

    if (pageItems.length === 0) {
      var empty = document.createElement("li");
      empty.className = "tw-empty" + (allDone ? " is-complete" : "");
      empty.textContent =
        allItems.length > 0 ? "计划已全部完成" : "暂无计划";
      els.twList.appendChild(empty);
    } else {
      pageItems.forEach(function (item) {
        var isNewDone = newlyDone[item.id] === true;
        var isNewUndone =
          newlyUndone[item.id] === true && config.showCompleted !== "hide";
        var li = document.createElement("li");
        li.className =
          "tw-item" +
          (item.done ? " is-done" : "") +
          (isNewDone ? " is-newly-done" : "") +
          (isNewUndone ? " is-newly-undone" : "");
        li.setAttribute("data-id", item.id);

        var checkbox = document.createElement("span");
        checkbox.className =
          "w10-checkbox w10-checkbox--static" +
          (item.done ? " w10-checkbox--checked" : "");
        var box = document.createElement("span");
        box.className = "w10-checkbox__box";
        box.setAttribute("aria-hidden", "true");
        box.innerHTML =
          '<svg class="w10-checkbox__icon w10-checkbox__icon--check" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8.5l4.5 4.5L14 4"/></svg>' +
          '<svg class="w10-checkbox__icon w10-checkbox__icon--minus" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8h11"/></svg>';
        checkbox.appendChild(box);

        var text = document.createElement("span");
        text.className = "tw-text";
        text.textContent = item.text;
        text.setAttribute("data-text", item.text);

        li.appendChild(checkbox);
        li.appendChild(text);
        els.twList.appendChild(li);
      });
    }

    // FLIP：置底排序时让已有条目平滑移动到新位置
    if (previousTops) {
      var newNodes = els.twList.querySelectorAll(".tw-item[data-id]");
      Array.prototype.forEach.call(newNodes, function (node) {
        var id = node.getAttribute("data-id");
        if (!Object.prototype.hasOwnProperty.call(previousTops, id)) return;
        var delta = previousTops[id] - node.offsetTop;
        if (Math.abs(delta) < 0.5) return;
        node.style.transition = "none";
        node.style.transform = "translateY(" + delta + "px)";
        void node.offsetHeight;
        node.style.transition = "";
        node.style.transform = "";
      });
    }

    var nextSnapshot = {};
    allItems.forEach(function (item) {
      nextSnapshot[item.id] = item.done;
    });
    todo.previousDone = nextSnapshot;
    todo.allDone = allDone;
    todo.hasSnapshot = true;

    els.twFooter.hidden = pageCount <= 1;
    els.twPage.textContent =
      pageCount > 1 ? todo.pageIndex + 1 + " / " + pageCount : "";

    if (deferSort) {
      todo.layoutTimer = setTimeout(function () {
        todo.layoutTimer = null;
        if (!widgetConfig.todo.enabled) return;
        renderTodo({ reason: "layout" });
      }, TODO_REORDER_DELAY_MS);
    }

    if (hideTransition) {
      var hidingIds = newlyDone;
      todo.hideTimer = setTimeout(function () {
        todo.hideTimer = null;
        if (!widgetConfig.todo.enabled) return;
        markTodoLeaving(hidingIds);
        todo.leaveTimer = setTimeout(function () {
          todo.leaveTimer = null;
          if (!widgetConfig.todo.enabled) return;
          renderTodo({ reason: "settle" });
        }, TODO_HIDE_EXIT_DURATION_MS + 30);
      }, TODO_HIDE_EXIT_DELAY_MS);
    }

    if (shouldCelebrate) {
      scheduleTodoConfetti();
    }

    clearTodoPageTimer();
    if (pageCount > 1 && config.enabled) {
      todo.pageTimer = setInterval(function () {
        todo.pageIndex = (todo.pageIndex + 1) % todo.pageCount;
        renderTodo({ reason: "page" });
      }, config.pageDuration * 1000);
    }
  }

  /* ---------------- Now Playing ---------------- */

  function clearNowPlayingTimers() {
    if (np.collapseTimer) {
      clearTimeout(np.collapseTimer);
      np.collapseTimer = null;
    }
    if (np.marqueeTimer) {
      clearTimeout(np.marqueeTimer);
      np.marqueeTimer = null;
    }
    if (np.pauseTimer) {
      clearTimeout(np.pauseTimer);
      np.pauseTimer = null;
    }
    if (np.flyoutRetreatTimer) {
      clearTimeout(np.flyoutRetreatTimer);
      np.flyoutRetreatTimer = null;
    }
    if (np.popupUnfoldTimer) {
      clearTimeout(np.popupUnfoldTimer);
      np.popupUnfoldTimer = null;
    }
  }

  function clearPauseHideTimer() {
    if (np.pauseTimer) {
      clearTimeout(np.pauseTimer);
      np.pauseTimer = null;
    }
  }

  function clearFlyoutRetreatTimer() {
    if (np.flyoutRetreatTimer) {
      clearTimeout(np.flyoutRetreatTimer);
      np.flyoutRetreatTimer = null;
    }
  }

  function setPauseHidden(hidden) {
    np.pauseHidden = !!hidden && np.config.mode !== "flyout";
    if (els.npShell) {
      els.npShell.classList.toggle("is-pause-hidden", np.pauseHidden);
    }
  }

  function resetNowPlayingRuntime() {
    clearNowPlayingTimers();
    np.pauseStartedAt = 0;
    np.flyoutPhase = "hidden";
    np.pauseHidden = false;
    if (els.npShell) {
      els.npShell.classList.remove(
        "is-flyout-open",
        "is-pause-hidden",
        "is-popup-preparing",
        "is-popup-unfolding",
      );
    }
  }

  function clearDemoTimer() {
    if (np.demoExpireTimer) {
      clearTimeout(np.demoExpireTimer);
      np.demoExpireTimer = null;
    }
  }

  function settleArtwork(img, fallback, url) {
    if (!img || !fallback) return;
    var hasArtwork = typeof url === "string" && url.length > 0;
    var token = (img._artworkRequestToken || 0) + 1;
    img._artworkRequestToken = token;
    img.onload = function () {
      if (img._artworkRequestToken !== token) return;
      img.hidden = false;
      fallback.hidden = true;
    };
    img.onerror = function () {
      if (img._artworkRequestToken !== token) return;
      img.hidden = true;
      fallback.hidden = false;
    };
    if (hasArtwork) {
      img.hidden = true;
      fallback.hidden = false;
      img.src = url;
    } else {
      img.removeAttribute("src");
      img.hidden = true;
      fallback.hidden = false;
    }
  }

  function setNowPlayingContent(state) {
    var title = state.title || "未知曲目";
    var artist = state.artist || "未知艺术家";
    els.npTitle.textContent = title;
    els.npArtist.textContent = artist;
    settleArtwork(els.npArtworkImg, els.npArtworkFallback, state.artworkUrl);
  }

  function applyNowPlayingControls(config) {
    var showControls = true;
    if (config && typeof config.showControls === "boolean") {
      showControls = config.showControls;
    } else if (config && config.controls) {
      showControls =
        config.controls.prev !== false ||
        config.controls.play !== false ||
        config.controls.next !== false;
    }
    if (els.npControls) els.npControls.hidden = !showControls;
    if (els.npShell) {
      els.npShell.classList.toggle("is-controls-hidden", !showControls);
    }
  }

  function stopMarquee() {
    np.marqueeVersion += 1;
    if (np.marqueeTimer) {
      clearTimeout(np.marqueeTimer);
      np.marqueeTimer = null;
    }
    np.marqueeMode = null;
    if (!els.npTitleTrack) return;
    els.npTitleTrack.classList.remove(
      "is-scrolling",
      "is-looping",
      "is-returning",
    );
    els.npTitleTrack.removeAttribute("data-marquee-preset");
    els.npTitleTrack.style.removeProperty("--np-marquee-distance");
    els.npTitleTrack.style.removeProperty("--np-marquee-duration");
    els.npTitleTrack.style.removeProperty("--np-marquee-return-duration");
  }

  function getScrollPreset() {
    var name =
      np.config && typeof np.config.scrollPreset === "string"
        ? np.config.scrollPreset
        : "calm";
    if (!NP_SCROLL_PRESETS[name]) name = "calm";
    return { name: name, config: NP_SCROLL_PRESETS[name] };
  }

  function getExpandedScrollPreset() {
    var name =
      np.config && typeof np.config.expandedScrollPreset === "string"
        ? np.config.expandedScrollPreset
        : "brisk";
    if (!NP_EXPANDED_SCROLL_PRESETS[name]) name = "brisk";
    return { name: name, config: NP_EXPANDED_SCROLL_PRESETS[name] };
  }

  function scheduleMarquee(mode, onMeasured, delayMs) {
    stopMarquee();
    var waitMs = typeof delayMs === "number" ? delayMs : 60;
    var version = np.marqueeVersion;
    var wantsExpanded = mode === "once";

    function canStart() {
      if (version !== np.marqueeVersion) return false;
      if (els.np.hidden) return false;
      if (np.expanded !== wantsExpanded) {
        if (typeof onMeasured === "function") onMeasured(0);
        return false;
      }
      if (mode === "once" && np.config.mode === "strip") {
        if (typeof onMeasured === "function") onMeasured(0);
        return false;
      }
      if (mode === "loop" && np.config.mode === "always") return false;
      return true;
    }

    function measureOverflow() {
      var viewportWidth = els.npTitleTrack.parentElement
        ? els.npTitleTrack.parentElement.clientWidth
        : 0;
      return els.npTitle.scrollWidth - viewportWidth;
    }

    function startScroll() {
      if (!canStart()) return;
      var overflow = measureOverflow();
      if (overflow <= 4) {
        if (typeof onMeasured === "function") onMeasured(0);
        return;
      }

      var distance = Math.ceil(overflow + 8);
      var preset =
        mode === "loop" ? getScrollPreset() : getExpandedScrollPreset();
      var scrollTime =
        mode === "once"
          ? (distance / preset.config.speed) * 1000
          : Math.max(
              preset.config.minScroll,
              (distance / preset.config.speed) * 1000,
            );
      var duration =
        mode === "once"
          ? Math.max(
              preset.config.minDuration,
              scrollTime / NP_EXPANDED_SCROLL_TRAVEL,
            )
          : Math.max(
              preset.config.minDuration,
              scrollTime / preset.config.travel,
            );
      els.npTitleTrack.style.setProperty(
        "--np-marquee-distance",
        distance + "px",
      );
      els.npTitleTrack.style.setProperty(
        "--np-marquee-duration",
        Math.round(duration) + "ms",
      );
      if (preset) {
        els.npTitleTrack.setAttribute("data-marquee-preset", preset.name);
      }
      // 强制重排以重新触发滚动动画
      void els.npTitleTrack.offsetWidth;
      els.npTitleTrack.classList.add(
        mode === "once" ? "is-scrolling" : "is-looping",
      );
      np.marqueeMode = mode;
      if (mode === "once") {
        np.lastMarqueeDuration = Math.round(duration);
        if (typeof onMeasured === "function") {
          onMeasured(np.lastMarqueeDuration);
        }
      }
    }

    if (!canStart()) return;

    // 等待形态切换过渡、布局与字体稳定后再测量
    np.marqueeTimer = setTimeout(function () {
      np.marqueeTimer = null;
      if (!canStart()) return;
      if (measureOverflow() <= 4) {
        if (typeof onMeasured === "function") onMeasured(0);
        return;
      }
      if (NP_SCROLL_START_HOLD_MS <= 0) {
        startScroll();
        return;
      }
      // 长歌名开始滚动前额外停留，短标题不受影响
      np.marqueeTimer = setTimeout(function () {
        np.marqueeTimer = null;
        startScroll();
      }, NP_SCROLL_START_HOLD_MS);
    }, waitMs);
  }

  function startMarquee(onMeasured, delayMs) {
    scheduleMarquee("once", onMeasured, delayMs);
  }

  function startMiniMarquee(delayMs) {
    if (np.expanded || np.config.mode === "always") return;
    if (!els.np || els.np.hidden) return;
    scheduleMarquee("loop", null, delayMs);
  }

  function scheduleMiniMarqueeAfterCollapse() {
    if (np.marqueeTimer) {
      clearTimeout(np.marqueeTimer);
      np.marqueeTimer = null;
    }
    var version = np.marqueeVersion;
    np.marqueeTimer = setTimeout(function () {
      np.marqueeTimer = null;
      if (version !== np.marqueeVersion) return;
      if (
        np.config.mode !== "popup" ||
        np.expanded ||
        !els.np ||
        els.np.hidden
      ) {
        return;
      }
      returnTitleToStart();
    }, NP_MORPH_DURATION_MS + 80);
  }

  function startTitleReturn() {
    var track = els.npTitleTrack;
    if (!track || prefersReducedMotion()) return false;
    var isScrolling = track.classList.contains("is-scrolling");
    var distance = parseFloat(
      track.style.getPropertyValue("--np-marquee-distance"),
    );
    if (!isScrolling || !isFinite(distance) || distance <= 0) return false;

    var version = np.marqueeVersion;
    track.classList.remove("is-scrolling");
    track.style.setProperty(
      "--np-marquee-return-duration",
      NP_TITLE_RETURN_MS + "ms",
    );
    void track.offsetWidth;
    track.classList.add("is-returning");
    np.marqueeMode = "return";
    np.marqueeTimer = setTimeout(function () {
      np.marqueeTimer = null;
      if (version !== np.marqueeVersion) return;
      if (
        np.config.mode !== "popup" ||
        np.expanded ||
        !els.np ||
        els.np.hidden
      ) {
        return;
      }
      stopMarquee();
      startMiniMarquee(60);
    }, Math.max(NP_TITLE_RETURN_MS + 50, NP_MORPH_DURATION_MS + 80));
    return true;
  }

  function returnTitleToStart() {
    if (startTitleReturn()) return;
    startMiniMarquee(60);
  }

  function updatePlaybackState(state) {
    var playing = state && state.playbackStatus === "Playing";
    els.npShell.classList.toggle("is-paused", !playing);
  }

  function applyExpanded(expanded, options) {
    var opts = options || {};
    var next = !!expanded;
    var changed = np.expanded !== next;
    np.expanded = next;
    els.npShell.classList.toggle("is-expanded", np.expanded);
    if (!np.expanded) {
      if (changed && !opts.preserveMarquee) stopMarquee();
      if (np.collapseTimer) {
        clearTimeout(np.collapseTimer);
        np.collapseTimer = null;
      }
    }
  }

  function triggerPauseHide() {
    np.pauseTimer = null;
    var state = np.lastState;
    if (np.demoActive || !np.config.enabled || !np.config.pauseAutoHide) return;
    if (!state || !state.available || state.playbackStatus === "Playing") {
      return;
    }
    if (np.pauseHidden) return;
    setPauseHidden(true);
  }

  function schedulePauseHide(restart) {
    clearPauseHideTimer();
    var autoHide =
      np.config.mode !== "flyout" &&
      np.config.pauseAutoHide &&
      np.config.enabled &&
      !np.demoActive;
    var state = np.lastState;
    var paused = !!(
      state &&
      state.available &&
      state.playbackStatus !== "Playing"
    );
    if (!autoHide || !paused) {
      np.pauseStartedAt = 0;
      return;
    }
    if (np.pauseHidden) {
      np.pauseStartedAt = 0;
      return;
    }

    if (restart || !np.pauseStartedAt) {
      np.pauseStartedAt = Date.now();
    }
    var delayMs = np.config.pauseHideDelay * 1000;
    var remainingMs = delayMs - (Date.now() - np.pauseStartedAt);
    if (remainingMs <= 0) {
      triggerPauseHide();
      return;
    }
    np.pauseTimer = setTimeout(triggerPauseHide, remainingMs);
  }

  function finishFlyoutRetreat() {
    np.flyoutRetreatTimer = null;
    if (np.flyoutPhase !== "closing" || np.config.mode !== "flyout") return;
    np.flyoutPhase = "hidden";
    applyExpanded(false);
    renderNowPlayingVisibility();
  }

  function retreatFlyout() {
    if (np.config.mode !== "flyout") return;
    clearPauseHideTimer();
    np.pauseStartedAt = 0;
    if (np.collapseTimer) {
      clearTimeout(np.collapseTimer);
      np.collapseTimer = null;
    }
    if (np.flyoutPhase !== "open") return;
    np.flyoutPhase = "closing";
    els.npShell.classList.remove("is-flyout-open");
    clearFlyoutRetreatTimer();
    np.flyoutRetreatTimer = setTimeout(
      finishFlyoutRetreat,
      NP_FLYOUT_ANIMATION_MS + NP_FLYOUT_SETTLE_MS,
    );
  }

  function flyoutAllowsPlaybackState(playing) {
    var trigger = np.config.flyoutPlaybackTrigger;
    if (trigger === "playing") return playing;
    if (trigger === "paused") return !playing;
    return true;
  }

  function showFlyoutForTrack() {
    if (np.config.mode !== "flyout") return;
    clearPauseHideTimer();
    np.pauseStartedAt = 0;
    var wasOpen = np.flyoutPhase === "open";
    if (np.collapseTimer) {
      clearTimeout(np.collapseTimer);
      np.collapseTimer = null;
    }
    clearFlyoutRetreatTimer();
    applyExpanded(true);
    np.flyoutPhase = "open";
    renderNowPlayingVisibility();
    if (!wasOpen) {
      els.npShell.classList.remove("is-flyout-open");
      void els.np.offsetWidth;
      els.npShell.classList.add("is-flyout-open");
    }
    var delay = wasOpen
      ? 60
      : NP_FLYOUT_ANIMATION_MS + NP_FLYOUT_SETTLE_MS;
    startMarquee(function (marqueeDuration) {
      if (np.flyoutPhase !== "open" || np.config.mode !== "flyout") return;
      scheduleCollapse(marqueeDuration || 0);
    }, delay);
  }

  function scheduleCollapse(extraDelay) {
    if (np.collapseTimer) {
      clearTimeout(np.collapseTimer);
      np.collapseTimer = null;
    }
    if (np.config.mode !== "popup" && np.config.mode !== "flyout") return;
    var dwellMs = np.config.popupDuration * 1000;
    var requiredMs = dwellMs;
    if (extraDelay) {
      // 给标题留出完整滚动一遍 + 收尾停留的时间
      requiredMs = Math.max(dwellMs, extraDelay + 900);
    }
    np.collapseTimer = setTimeout(function () {
      np.collapseTimer = null;
      if (np.config.mode === "flyout") {
        retreatFlyout();
        return;
      }
      if (np.config.mode !== "popup") return;
      applyExpanded(false, { preserveMarquee: true });
      if (!startTitleReturn()) {
        scheduleMiniMarqueeAfterCollapse();
      }
    }, requiredMs);
  }

  function showPopupForTrack(alreadyExpanded, fromPauseHidden) {
    if (np.collapseTimer) {
      clearTimeout(np.collapseTimer);
      np.collapseTimer = null;
    }
    if (fromPauseHidden) {
      els.npShell.classList.add("is-popup-preparing");
      applyExpanded(true);
      void els.npShell.offsetWidth;
      els.npShell.classList.remove("is-popup-preparing");
      els.npShell.classList.add("is-popup-unfolding");
      if (np.popupUnfoldTimer) clearTimeout(np.popupUnfoldTimer);
      np.popupUnfoldTimer = setTimeout(function () {
        np.popupUnfoldTimer = null;
        els.npShell.classList.remove("is-popup-unfolding");
      }, NP_POPUP_REVEAL_MS);
      setPauseHidden(false);
      startMarquee(function (marqueeDuration) {
        if (!np.expanded || np.config.mode !== "popup") return;
        scheduleCollapse(marqueeDuration || 0);
      }, NP_POPUP_REVEAL_MS);
      return;
    }
    applyExpanded(true);
    var delay = alreadyExpanded ? 60 : NP_MORPH_DURATION_MS + 80;
    startMarquee(function (marqueeDuration) {
      if (!np.expanded || np.config.mode !== "popup") return;
      scheduleCollapse(marqueeDuration || 0);
    }, delay);
  }

  function renderNowPlayingVisibility() {
    if (!els.np) return;
    var enabled = np.config.enabled || np.demoActive;
    var state = np.lastState;
    var active = enabled && state && state.available;
    var mode = np.config.mode;

    if (!active) {
      els.np.hidden = true;
      els.npShell.classList.remove(
        "is-mode-popup",
        "is-mode-flyout",
        "is-mode-always",
        "is-mode-strip",
        "is-flyout-open",
        "is-pause-hidden",
        "is-popup-preparing",
        "is-popup-unfolding",
      );
      np.pauseHidden = false;
      applyExpanded(false);
      stopMarquee();
      return;
    }

    els.npShell.classList.toggle("is-mode-popup", mode === "popup");
    els.npShell.classList.toggle("is-mode-flyout", mode === "flyout");
    els.npShell.classList.toggle("is-mode-always", mode === "always");
    els.npShell.classList.toggle("is-mode-strip", mode === "strip");

    if (mode === "flyout") {
      setPauseHidden(false);
      if (np.flyoutPhase !== "closing") {
        els.np.dataset.flyoutDirection =
          np.config.flyoutDirection === "horizontal"
            ? "horizontal"
            : "vertical";
      }
      var flyoutVisible = np.flyoutPhase !== "hidden";
      els.np.hidden = !flyoutVisible;
      if (!flyoutVisible) {
        els.npShell.classList.remove("is-flyout-open");
        if (np.expanded) applyExpanded(false);
      }
      updatePlaybackState(state);
      return;
    }

    np.flyoutPhase = "hidden";
    els.npShell.classList.remove("is-flyout-open");
    if (mode === "popup") {
      els.np.dataset.flyoutDirection =
        np.config.flyoutDirection === "horizontal"
          ? "horizontal"
          : "vertical";
    }
    els.np.hidden = false;
    els.npShell.classList.toggle("is-pause-hidden", np.pauseHidden);
    if (mode === "always") {
      applyExpanded(true);
    } else if (mode === "strip") {
      applyExpanded(false);
    }
    updatePlaybackState(state);
  }

  function handleFlyoutState(
    nextState,
    isNewTrack,
    wasActiveTrack,
    wasPlaying,
  ) {
    var playing = nextState.playbackStatus === "Playing";
    if (np.pauseHidden) setPauseHidden(false);
    clearPauseHideTimer();
    np.pauseStartedAt = 0;

    if (np.demoActive) {
      showFlyoutForTrack();
      return;
    }

    if (!wasActiveTrack) {
      renderNowPlayingVisibility();
      return;
    }

    if (isNewTrack) {
      if (flyoutAllowsPlaybackState(playing)) {
        showFlyoutForTrack();
      } else if (np.flyoutPhase === "open") {
        retreatFlyout();
      } else if (np.flyoutPhase === "hidden") {
        renderNowPlayingVisibility();
      }
      return;
    }

    if (wasPlaying !== playing && flyoutAllowsPlaybackState(playing)) {
      showFlyoutForTrack();
    }
  }

  function applyNowPlayingState(nextState, options) {
    var opts = options || {};
    if (!els.np) return;
    if (!nextState || !nextState.available) {
      if (np.demoActive) return;
      np.lastState = nextState || null;
      np.activeTrackId = null;
      np.activeArtworkUrl = null;
      np.initialized = true;
      resetNowPlayingRuntime();
      stopMarquee();
      renderNowPlayingVisibility();
      return;
    }

    if (np.demoActive && !opts.demo) return;

    var previousState = np.lastState;
    var wasAvailable = !!(previousState && previousState.available);
    var wasPlaying = !!(
      wasAvailable && previousState.playbackStatus === "Playing"
    );
    var previousTrackId = np.activeTrackId;
    var isNewTrack = nextState.trackId !== previousTrackId;
    var wasInitialized = np.initialized;
    var playing = nextState.playbackStatus === "Playing";
    var wasWidgetHidden = !!els.np.hidden || np.pauseHidden;
    var resumeFromPauseHidden = false;
    var shouldPopupFromHidden =
      np.config.mode === "popup" &&
      playing &&
      !wasPlaying &&
      wasWidgetHidden;
    np.lastState = nextState;
    np.initialized = true;

    var artworkUrl = nextState.artworkUrl || null;
    var artworkChanged = artworkUrl !== np.activeArtworkUrl;
    if (isNewTrack) {
      np.activeTrackId = nextState.trackId;
      np.activeArtworkUrl = artworkUrl;
      setNowPlayingContent(nextState);
      stopMarquee();
    } else if (artworkChanged) {
      // 封面可能比曲目信息晚到，同一首歌内也要继续更新
      np.activeArtworkUrl = artworkUrl;
      settleArtwork(els.npArtworkImg, els.npArtworkFallback, artworkUrl);
    }
    var enabled = np.config.enabled || np.demoActive;
    renderNowPlayingVisibility();
    if (!enabled || !np.lastState || !np.lastState.available) return;

    updatePlaybackState(nextState);

    if (np.config.mode === "flyout") {
      handleFlyoutState(
        nextState,
        isNewTrack,
        wasInitialized && wasAvailable,
        wasPlaying,
      );
      return;
    }

    if (!np.demoActive) {
      if (playing) {
        clearPauseHideTimer();
        np.pauseStartedAt = 0;
        if (np.pauseHidden) {
          if (np.config.mode === "popup") {
            resumeFromPauseHidden = true;
          } else {
            setPauseHidden(false);
          }
        }
      } else if (!np.pauseHidden) {
        schedulePauseHide(isNewTrack || wasPlaying || !np.pauseTimer);
      } else {
        clearPauseHideTimer();
        np.pauseStartedAt = 0;
      }
    }
    if (!isNewTrack && !shouldPopupFromHidden) {
      if (resumeFromPauseHidden) setPauseHidden(false);
      return;
    }

    if (np.pauseHidden && !resumeFromPauseHidden) {
      applyExpanded(np.config.mode === "always");
      return;
    }

    if (np.config.mode === "always") {
      applyExpanded(true);
      if (opts.allowMarquee !== false) startMarquee();
      return;
    }

    if (np.config.mode === "strip") {
      applyExpanded(false);
      if (opts.allowMarquee !== false) startMiniMarquee(60);
      return;
    }

    // popup 模式：首次进入页面只显示收起条，之后换歌才弹出
    if (opts.initial === true || !wasInitialized) {
      if (resumeFromPauseHidden) setPauseHidden(false);
      applyExpanded(false);
      if (opts.allowMarquee !== false) startMiniMarquee(60);
      return;
    }

    showPopupForTrack(np.expanded, resumeFromPauseHidden);
  }

  function handleLiveNowPlaying(state) {
    np.liveState = state;
    if (!els.np) {
      np.pendingState = state;
      return;
    }
    if (np.demoActive) return;
    applyNowPlayingState(state, { initial: !np.initialized });
  }

  function fetchNowPlayingState() {
    if (!np.config.enabled) return;
    fetch(getApiBase() + "/api/widgets/now-playing", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (state) {
        handleLiveNowPlaying(state);
      })
      .catch(function () {
        // 离线时保留当前画面，等待下一次 SSE 重连或轮询
      });
  }

  function startFallbackPolling() {
    if (np.pollTimer) return;
    np.pollTimer = setInterval(function () {
      if (!np.config.enabled || np.streamConnected) return;
      fetchNowPlayingState();
    }, 2500);
  }

  function ensureNowPlayingUpdates() {
    if (!np.config.enabled) return;
    startFallbackPolling();
    if (!np.streamConnected) fetchNowPlayingState();
  }

  function configureNowPlaying(previousConfig) {
    var previous = previousConfig || np.config;
    var modeChanged = previous.mode !== np.config.mode;
    var enabledChanged = !!previous.enabled !== !!np.config.enabled;
    var presentationReset = modeChanged || enabledChanged;

    applyNowPlayingPlacement(els.np, np.config);
    applyNowPlayingControls(np.config);

    if (np.demoActive && presentationReset) {
      clearDemoTimer();
      np.demoActive = false;
      np.lastState = np.liveState || null;
    }

    if (!np.config.enabled && !np.demoActive) {
      resetNowPlayingRuntime();
      stopMarquee();
      applyExpanded(false);
      np.activeTrackId = null;
      np.activeArtworkUrl = null;
      np.initialized = false;
      renderNowPlayingVisibility();
      return;
    }

    if (np.config.enabled) {
      ensureNowPlayingUpdates();
    }

    if (presentationReset) {
      var state = np.lastState;
      var preservePauseHidden =
        np.config.enabled &&
        np.config.mode !== "flyout" &&
        previous.mode !== "flyout" &&
        np.pauseHidden &&
        state &&
        state.available &&
        state.playbackStatus !== "Playing";
      stopMarquee();
      resetNowPlayingRuntime();
      applyExpanded(false);
      np.activeTrackId = null;
      np.initialized = false;
      np.pauseHidden = preservePauseHidden;
      if (np.config.enabled && state) {
        applyNowPlayingState(state, { initial: true });
      } else {
        renderNowPlayingVisibility();
      }
      return;
    }

    if (np.config.mode !== "flyout") {
      if (!np.config.pauseAutoHide) {
        clearPauseHideTimer();
        np.pauseStartedAt = 0;
        if (np.pauseHidden) setPauseHidden(false);
      } else if (!np.pauseHidden) {
        var currentState = np.lastState;
        if (
          currentState &&
          currentState.available &&
          currentState.playbackStatus !== "Playing" &&
          !np.demoActive
        ) {
          schedulePauseHide(false);
        } else {
          clearPauseHideTimer();
          np.pauseStartedAt = 0;
        }
      }
    }
    renderNowPlayingVisibility();
  }

  function buildDemoArtwork(seed) {
    var theme = "#006eca";
    try {
      theme =
        getComputedStyle(document.documentElement)
          .getPropertyValue("--theme-color")
          .trim() || theme;
    } catch (error) {
      // ignore
    }
    var offset = (seed * 37) % 120;
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">' +
      '<rect width="400" height="400" fill="#141414"/>' +
      '<rect x="18" y="18" width="364" height="364" fill="' +
      theme +
      '"/>' +
      '<rect x="' +
      (50 + offset) +
      '" y="50" width="180" height="180" fill="#ffffff" opacity="0.92"/>' +
      '<rect x="' +
      (170 - offset / 2) +
      '" y="180" width="180" height="140" fill="#101010" opacity="0.72"/>' +
      '<rect x="48" y="318" width="210" height="10" fill="#ffffff" opacity="0.9"/>' +
      '<rect x="48" y="340" width="140" height="6" fill="#ffffff" opacity="0.55"/>' +
      "</svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function handleDemoTrack() {
    if (!isPreview || !els.np) return;
    np.demoCounter += 1;
    np.demoActive = true;
    clearDemoTimer();
    stopMarquee();
    resetNowPlayingRuntime();
    applyExpanded(false);
    np.activeTrackId = null;
    np.activeArtworkUrl = null;
    var state = {
      available: true,
      supported: true,
      trackId: "demo-" + Date.now() + "-" + np.demoCounter,
      title: "这是一个用于预览滚动效果的特别长的歌曲标题 Demo Track",
      artist: "演示歌手 · Windows 10 Now Playing",
      album: "Demo Album",
      playbackStatus: "Playing",
      artworkUrl: buildDemoArtwork(np.demoCounter),
    };
    np.lastState = state;
    np.initialized = true;
    applyNowPlayingState(state, { demo: true, initial: false });
    var stayMs =
      (np.config.mode === "popup" || np.config.mode === "flyout"
        ? np.config.popupDuration + 5
        : 9) * 1000;
    np.demoExpireTimer = setTimeout(function () {
      np.demoExpireTimer = null;
      np.demoActive = false;
      stopMarquee();
      resetNowPlayingRuntime();
      applyExpanded(false);
      np.activeTrackId = null;
      np.activeArtworkUrl = null;
      np.initialized = false;
      if (np.config.enabled) {
        ensureNowPlayingUpdates();
        if (np.liveState) {
          np.lastState = np.liveState;
          applyNowPlayingState(np.liveState, { initial: true });
        } else {
          np.lastState = null;
          renderNowPlayingVisibility();
        }
      } else {
        np.lastState = null;
        renderNowPlayingVisibility();
      }
    }, stayMs);
  }

  /* ---------------- 直播状态卡片 ---------------- */

  function statusCardGlyph(icon) {
    return String.fromCodePoint(
      parseInt(utils.getStatusCardIconCode(icon), 16),
    );
  }

  function updateStatusCardNode(node, card) {
    node.icon.textContent = statusCardGlyph(card.icon);
    if (card.text) {
      if (!node.label) {
        node.label = document.createElement("span");
        node.label.className = "sc-label";
        node.cardEl.appendChild(node.label);
      }
      node.label.textContent = card.text;
    } else if (node.label) {
      if (node.label.parentNode) {
        node.label.parentNode.removeChild(node.label);
      }
      node.label = null;
    }
  }

  function createStatusCardNode(card) {
    var slot = document.createElement("div");
    slot.className = "sc-slot";
    var shell = document.createElement("div");
    shell.className = "sc-shell";
    var cardEl = document.createElement("div");
    cardEl.className = "sc-card";

    var icon = document.createElement("span");
    icon.className = "sc-icon";
    icon.setAttribute("aria-hidden", "true");
    cardEl.appendChild(icon);
    shell.appendChild(cardEl);
    slot.appendChild(shell);

    var node = {
      id: card.id,
      slot: slot,
      shell: shell,
      cardEl: cardEl,
      icon: icon,
      label: null,
      timer: null,
      closing: false,
    };
    updateStatusCardNode(node, card);
    return node;
  }

  function clearStatusNodeTimer(node) {
    if (node && node.timer) {
      clearTimeout(node.timer);
      node.timer = null;
    }
  }

  function removeStatusCardNode(node) {
    clearStatusNodeTimer(node);
    if (node.slot.parentNode) {
      node.slot.parentNode.removeChild(node.slot);
    }
    if (sc.nodes[node.id] === node) {
      delete sc.nodes[node.id];
    }
    sc.order = sc.order.filter(function (id) {
      return id !== node.id;
    });
    if (els.statusCards && sc.order.length === 0) {
      els.statusCards.hidden = true;
    }
  }

  function closeStatusCardNode(node, immediate) {
    if (node.closing) return;
    node.closing = true;
    clearStatusNodeTimer(node);
    node.slot.classList.remove("is-open");
    if (immediate || prefersReducedMotion()) {
      removeStatusCardNode(node);
      return;
    }
    node.timer = setTimeout(function () {
      node.timer = null;
      if (node.closing && sc.nodes[node.id] === node) {
        removeStatusCardNode(node);
      }
    }, SC_EXIT_DELAY_MS);
  }

  function clearStatusCardTimers() {
    Object.keys(sc.nodes).forEach(function (id) {
      clearStatusNodeTimer(sc.nodes[id]);
    });
  }

  function renderStatusCards(config) {
    if (!els.statusCards || !els.scRow) return;
    applyWidgetPlacement(els.statusCards, config);

    var initial = !sc.initialized;
    var immediate = prefersReducedMotion();
    var previousOrder = sc.order.slice();
    var desiredCards = config.cards.filter(function (card) {
      return card.enabled;
    });
    if (config.oopzMuteLink === true && op.selfMuted === true) {
      desiredCards.unshift({
        id: SC_OOPZ_MUTE_CARD_ID,
        icon: config.oopzMuteLinkIcon,
        text: config.oopzMuteLinkText,
        enabled: true,
      });
    }
    var desiredIds = {};
    desiredCards.forEach(function (card) {
      desiredIds[card.id] = true;
    });

    previousOrder.forEach(function (id) {
      var node = sc.nodes[id];
      if (node && !desiredIds[id]) {
        closeStatusCardNode(node, immediate);
      }
    });

    var newNodes = [];
    var reopenNodes = [];
    desiredCards.forEach(function (card) {
      var node = sc.nodes[card.id];
      if (!node) {
        node = createStatusCardNode(card);
        sc.nodes[card.id] = node;
        newNodes.push(node);
        if (initial) {
          node.slot.classList.add("is-open");
        }
        return;
      }
      updateStatusCardNode(node, card);
      if (node.closing) {
        clearStatusNodeTimer(node);
        node.closing = false;
        reopenNodes.push(node);
      }
    });

    var nextOrder = desiredCards.map(function (card) {
      return card.id;
    });
    previousOrder.forEach(function (id, index) {
      var node = sc.nodes[id];
      if (node && node.closing) {
        nextOrder.splice(Math.min(index, nextOrder.length), 0, id);
      }
    });

    var cursor = els.scRow.firstChild;
    nextOrder.forEach(function (id) {
      var node = sc.nodes[id];
      if (!node) return;
      if (node.slot === cursor) {
        cursor = cursor.nextSibling;
      } else {
        els.scRow.insertBefore(node.slot, cursor);
      }
    });
    sc.order = nextOrder;
    els.statusCards.hidden = nextOrder.length === 0;

    if (!initial) {
      if (newNodes.length > 0) {
        void els.scRow.offsetWidth;
        newNodes.forEach(function (node) {
          if (sc.nodes[node.id] === node && !node.closing) {
            node.slot.classList.add("is-open");
          }
        });
      }
      reopenNodes.forEach(function (node) {
        if (sc.nodes[node.id] === node && !node.closing) {
          node.slot.classList.add("is-open");
        }
      });
    }
    sc.initialized = true;
  }

  /* ---------------- Oopz 语音 ---------------- */

  function updateOopzSelfMuted() {
    var previousMuted = op.selfMuted;
    var previousAmbiguous = op.selfAmbiguous;
    var target = String(op.config.selfName || "").trim();
    var muted = false;
    var ambiguous = false;
    if (target && op.state && op.state.supported !== false && op.state.voice) {
      var matches = op.state.members.filter(function (member) {
        return member.name === target;
      });
      if (matches.length === 1) {
        muted = matches[0].muted === true;
      } else if (matches.length > 1) {
        ambiguous = true;
      }
    }
    op.selfMuted = muted;
    op.selfAmbiguous = ambiguous;
    return previousMuted !== muted || previousAmbiguous !== ambiguous;
  }

  function normalizeOopzIncomingState(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var supported = source.supported !== false;
    var connected = supported && source.connected === true;
    var voice = connected && source.voice === true;
    var rawMembers =
      voice && Array.isArray(source.members) ? source.members : [];
    var members = [];
    rawMembers.forEach(function (item, index) {
      if (!item || typeof item !== "object") return;
      var name =
        typeof item.name === "string"
          ? item.name.trim().slice(0, 80)
          : "";
      if (!name) return;
      var key =
        typeof item.key === "string" && item.key
          ? item.key
          : name + "#" + index;
      var avatarUrl =
        typeof item.avatarUrl === "string" &&
        /^\/api\/widgets\/oopz\/avatar\/[a-f0-9]{40}$/i.test(item.avatarUrl)
          ? item.avatarUrl
          : "";
      members.push({
        key: key,
        name: name,
        avatarUrl: avatarUrl,
        talking: item.talking === true,
        muted: item.muted === true,
      });
    });
    return {
      supported: supported,
      connected: connected,
      voice: voice,
      members: members,
      updatedAt: Number(source.updatedAt) || Date.now(),
    };
  }

  function handleOopzState(raw) {
    ensureDom();
    var nextState = normalizeOopzIncomingState(raw);
    var now = Date.now();
    var previousSpoke = op.lastSpokeAt;
    var nextSpoke = {};
    nextState.members.forEach(function (member) {
      var last = previousSpoke[member.key];
      nextSpoke[member.key] = member.talking
        ? now
        : typeof last === "number"
          ? last
          : now;
    });
    op.lastSpokeAt = nextSpoke;
    op.state = nextState;
    var selfChanged = updateOopzSelfMuted();
    renderOopz();
    if (selfChanged) renderStatusCards(widgetConfig.statusCards);
  }

  function createOopzCardNode(action) {
    var el = document.createElement("div");
    el.className = action ? "op-member op-toast" : "op-member";

    var avatarEl = document.createElement("span");
    avatarEl.className = "op-avatar";
    avatarEl.setAttribute("aria-hidden", "true");
    var img = document.createElement("img");
    img.className = "op-avatar-img";
    img.alt = "";
    img.decoding = "async";
    img.hidden = true;
    var fallback = document.createElement("span");
    fallback.className = "op-avatar-fallback";
    fallback.setAttribute("aria-hidden", "true");
    fallback.textContent = String.fromCodePoint(0xe720);
    avatarEl.appendChild(img);
    avatarEl.appendChild(fallback);

    var nameEl = document.createElement("span");
    nameEl.className = "op-name";
    el.appendChild(avatarEl);
    el.appendChild(nameEl);

    var actionEl = null;
    if (action) {
      actionEl = document.createElement("span");
      actionEl.className = "op-toast-action";
      el.appendChild(actionEl);
    }

    var node = {
      el: el,
      avatarEl: avatarEl,
      img: img,
      fallback: fallback,
      nameEl: nameEl,
      actionEl: actionEl,
      action: action || null,
      member: null,
      imageSrc: "",
      avatarLoaded: false,
      closing: false,
      timer: null,
      enterTimer: null,
      enterCleanup: null,
      expired: false,
    };

    img.addEventListener("load", function () {
      if (!node.imageSrc || img.getAttribute("src") !== node.imageSrc) return;
      node.avatarLoaded = true;
      updateOopzCardDisplay(node, node.member, op.config, node.action);
    });
    img.addEventListener("error", function () {
      node.avatarLoaded = false;
      updateOopzCardDisplay(node, node.member, op.config, node.action);
    });

    return node;
  }

  function updateOopzCardDisplay(node, member, config, action) {
    if (!node || !member) return;
    node.member = member;
    var nameMode = config.nameMode;
    var hasName = nameMode !== "hidden";
    var showAvatar = config.showAvatar === true;
    var showAvatarBox = showAvatar || !hasName;

    node.el.classList.toggle("is-avatar-hidden", !showAvatarBox);
    node.nameEl.classList.toggle("is-hidden", !hasName);
    if (!hasName) {
      node.nameEl.textContent = "";
    } else if (nameMode === "mask") {
      node.nameEl.textContent = utils.OOPZ_NAME_MASK || "***";
    } else {
      node.nameEl.textContent = member.name;
    }

    var imageUrl = showAvatar ? member.avatarUrl : "";
    if (imageUrl) {
      if (node.imageSrc !== imageUrl) {
        node.imageSrc = imageUrl;
        node.avatarLoaded = false;
        node.img.src = imageUrl;
      }
    } else {
      node.imageSrc = "";
      node.avatarLoaded = false;
      node.img.removeAttribute("src");
    }
    var showImage = !!imageUrl && node.avatarLoaded;
    node.img.hidden = !showImage;
    node.fallback.hidden = showImage;

    if (node.actionEl) {
      node.actionEl.textContent = action === "join" ? "加入语音" : "离开语音";
      node.el.classList.toggle("is-leave", action === "leave");
    }
  }

  function getOopzSceneScale() {
    try {
      var value = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--scene-scale",
        ),
      );
      return isFinite(value) && value > 0 ? value : 1;
    } catch (error) {
      return 1;
    }
  }

  function getOopzStackHeight() {
    if (!els.layer) return 0;
    var sceneScale = getOopzSceneScale();
    var layerHeight = els.layer.clientHeight || 0;
    var marginY = op.config.marginY * sceneScale;
    var available = Math.max(0, layerHeight - marginY * 2);
    var scale = op.config.scale || 1;
    return available / scale;
  }

  function layoutOopzPanel() {
    if (!els.oopz || !els.opPanel) return;
    var entries = op.panel.order
      .map(function (key) {
        return op.panel.nodes[key];
      })
      .filter(function (node) {
        return !!(node && node.el && node.el.parentNode);
      });
    if (entries.length === 0) {
      els.oopz.hidden = true;
      return;
    }
    var sceneScale = getOopzSceneScale();
    var gap = OOPZ_STACK_GAP * sceneScale;
    var heights = [];
    var widths = [];
    var total = 0;
    entries.forEach(function (node, index) {
      var height = node.el.offsetHeight || 0;
      var width = node.el.offsetWidth || 0;
      heights.push(height);
      widths.push(width);
      total += height + (index > 0 ? gap : 0);
    });
    var stackHeight = getOopzStackHeight();
    var maxWidth = Math.max.apply(null, widths.concat([0]));
    els.opPanel.style.width = maxWidth + "px";
    els.opPanel.style.height = stackHeight + "px";
    els.oopz.style.width = maxWidth + "px";
    els.oopz.style.height = stackHeight + "px";
    var bottomAligned = op.config.anchor.indexOf("bottom") === 0;
    var top = bottomAligned ? Math.max(0, stackHeight - total) : 0;
    entries.forEach(function (node, index) {
      node.el.style.left = "0px";
      node.el.style.top = top.toFixed(2) + "px";
      top += heights[index] + gap;
    });
  }

  function layoutOopzToasts() {
    if (!els.oopzToasts || !els.opToastList) return;
    var entries = op.toasts.filter(function (node) {
      return !!(node && node.el && node.el.parentNode);
    });
    if (entries.length === 0) {
      els.oopzToasts.hidden = true;
      return;
    }
    var sceneScale = getOopzSceneScale();
    var gap = OOPZ_STACK_GAP * sceneScale;
    var heights = [];
    var widths = [];
    var total = 0;
    entries.forEach(function (node, index) {
      var height = node.el.offsetHeight || 0;
      var width = node.el.offsetWidth || 0;
      heights.push(height);
      widths.push(width);
      total += height + (index > 0 ? gap : 0);
    });
    var stackHeight = getOopzStackHeight();
    var maxWidth = Math.max.apply(null, widths.concat([0]));
    els.opToastList.style.width = maxWidth + "px";
    els.opToastList.style.height = stackHeight + "px";
    els.oopzToasts.style.width = maxWidth + "px";
    els.oopzToasts.style.height = stackHeight + "px";

    var anchor = op.config.toastAnchor || "top-center";
    var top;
    if (anchor.indexOf("bottom") === 0) {
      top = Math.max(0, stackHeight - total);
    } else if (anchor.indexOf("center-") === 0) {
      top = Math.max(0, (stackHeight - total) / 2);
    } else {
      top = 0;
    }
    var rightAligned = anchor.indexOf("right") >= 0;
    var centerAligned =
      anchor === "top-center" || anchor === "bottom-center";
    entries.forEach(function (node, index) {
      var left = 0;
      if (rightAligned) {
        left = Math.max(0, maxWidth - widths[index]);
      } else if (centerAligned) {
        left = Math.max(0, (maxWidth - widths[index]) / 2);
      }
      node.el.style.left = left.toFixed(2) + "px";
      node.el.style.top = top.toFixed(2) + "px";
      top += heights[index] + gap;
    });
  }

  function layoutOopzStacks() {
    layoutOopzPanel();
    layoutOopzToasts();
  }

  function scheduleOopzLayout() {
    if (op.layoutFrame) return;
    var raf =
      typeof global.requestAnimationFrame === "function"
        ? global.requestAnimationFrame.bind(global)
        : function (callback) {
            return setTimeout(callback, 16);
          };
    op.layoutFrame = raf(function () {
      op.layoutFrame = null;
      layoutOopzStacks();
    });
  }

  function clearOopzMemberTimer(node) {
    if (node && node.timer) {
      clearTimeout(node.timer);
      node.timer = null;
    }
  }

  function stopOopzEnterAnimation(node) {
    if (!node || !node.el) return;
    if (node.enterTimer) {
      clearTimeout(node.enterTimer);
      node.enterTimer = null;
    }
    if (node.enterCleanup) {
      node.el.removeEventListener("animationend", node.enterCleanup);
      node.enterCleanup = null;
    }
    node.el.classList.remove("is-entering");
  }

  function startOopzEnterAnimation(node) {
    if (!node || !node.el) return;
    stopOopzEnterAnimation(node);
    node.el.classList.remove("is-leaving");
    node.el.classList.add("is-entering");
    var cleanup = function (event) {
      if (
        event &&
        event.animationName &&
        event.animationName !== "widget-toast-in"
      ) {
        return;
      }
      node.el.classList.remove("is-entering");
      if (node.enterCleanup === cleanup) {
        node.el.removeEventListener("animationend", cleanup);
        node.enterCleanup = null;
      }
      if (node.enterTimer) {
        clearTimeout(node.enterTimer);
        node.enterTimer = null;
      }
    };
    node.enterCleanup = cleanup;
    node.el.addEventListener("animationend", cleanup);
    node.enterTimer = setTimeout(cleanup, OP_ENTER_CLEANUP_MS);
  }

  function removeOopzPanelNode(key) {
    var node = op.panel.nodes[key];
    if (!node) return;
    stopOopzEnterAnimation(node);
    clearOopzMemberTimer(node);
    if (node.el.parentNode) node.el.parentNode.removeChild(node.el);
    delete op.panel.nodes[key];
    op.panel.order = op.panel.order.filter(function (id) {
      return id !== key;
    });
    if (els.oopz && op.panel.order.length === 0) {
      els.oopz.hidden = true;
      els.oopz.style.width = "";
      els.oopz.style.height = "";
      if (els.opPanel) {
        els.opPanel.style.width = "";
        els.opPanel.style.height = "";
      }
    } else {
      layoutOopzPanel();
    }
  }

  function closeOopzPanelNode(key, immediate) {
    var node = op.panel.nodes[key];
    if (!node || node.closing) return;
    node.closing = true;
    stopOopzEnterAnimation(node);
    clearOopzMemberTimer(node);
    if (immediate || prefersReducedMotion()) {
      removeOopzPanelNode(key);
      return;
    }
    node.el.classList.add("is-leaving");
    node.timer = setTimeout(function () {
      node.timer = null;
      if (node.closing && op.panel.nodes[key] === node) {
        removeOopzPanelNode(key);
      }
    }, OP_EXIT_DELAY_MS);
  }

  function clearOopzPanel() {
    Object.keys(op.panel.nodes).forEach(function (key) {
      var node = op.panel.nodes[key];
      stopOopzEnterAnimation(node);
      clearOopzMemberTimer(node);
    });
    op.panel.nodes = {};
    op.panel.order = [];
    op.panel.initialized = false;
    if (els.opPanel) {
      clearElement(els.opPanel);
      els.opPanel.style.width = "";
      els.opPanel.style.height = "";
    }
    if (els.oopz) {
      els.oopz.hidden = true;
      els.oopz.style.width = "";
      els.oopz.style.height = "";
    }
  }

  function renderOopzPanel() {
    if (!els.oopz || !els.opPanel) return;
    var config = op.config;
    applyWidgetPlacement(els.oopz, config);
    if (
      !config.enabled ||
      !op.state ||
      op.state.supported === false ||
      !op.state.connected ||
      !op.state.voice
    ) {
      clearOopzPanel();
      return;
    }

    var now = Date.now();
    var desired = [];
    op.state.members.forEach(function (member) {
      if (member.muted) return;
      var active = member.talking === true;
      if (config.inactiveMode === "hide") {
        if (active) desired.push({ member: member, active: true });
        return;
      }
      if (!active && config.idleHide) {
        var last =
          typeof op.lastSpokeAt[member.key] === "number"
            ? op.lastSpokeAt[member.key]
            : now;
        if (now - last >= config.idleTimeout * 1000) return;
      }
      desired.push({ member: member, active: active });
    });

    var desiredKeys = {};
    desired.forEach(function (item) {
      desiredKeys[item.member.key] = true;
    });
    Object.keys(op.panel.nodes).forEach(function (key) {
      if (!desiredKeys[key]) closeOopzPanelNode(key, false);
    });

    var initial = !op.panel.initialized;
    var newNodes = [];
    var reopenNodes = [];
    desired.forEach(function (item) {
      var key = item.member.key;
      var node = op.panel.nodes[key];
      if (!node) {
        node = createOopzCardNode(null);
        node.el.style.transition = "none";
        op.panel.nodes[key] = node;
        newNodes.push(node);
      } else if (node.closing) {
        clearOopzMemberTimer(node);
        node.closing = false;
        node.el.classList.remove("is-leaving");
        reopenNodes.push(node);
      }
      updateOopzCardDisplay(node, item.member, config, null);
      node.el.classList.toggle("is-speaking", item.active);
      node.el.classList.toggle("is-inactive", !item.active);
    });

    var desiredOrder = desired.map(function (item) {
      return item.member.key;
    });
    var previousOrder = op.panel.order.slice();
    var nextOrder = desiredOrder.slice();
    previousOrder.forEach(function (key, index) {
      var node = op.panel.nodes[key];
      if (node && node.closing && !desiredKeys[key]) {
        nextOrder.splice(Math.min(index, nextOrder.length), 0, key);
      }
    });

    var cursor = els.opPanel.firstChild;
    nextOrder.forEach(function (key) {
      var node = op.panel.nodes[key];
      if (!node) return;
      if (node.el === cursor) {
        cursor = cursor.nextSibling;
      } else {
        els.opPanel.insertBefore(node.el, cursor);
      }
    });
    op.panel.order = nextOrder;
    els.oopz.hidden = nextOrder.length === 0;
    op.panel.initialized = true;
    layoutOopzPanel();

    if (newNodes.length > 0 || reopenNodes.length > 0) {
      void els.opPanel.offsetWidth;
      newNodes.forEach(function (node) {
        node.el.style.transition = "";
      });
      if (!initial) {
        newNodes.forEach(function (node) {
          if (node.el.parentNode && !node.closing) {
            startOopzEnterAnimation(node);
          }
        });
      }
      reopenNodes.forEach(function (node) {
        if (node.el.parentNode && !node.closing) {
          startOopzEnterAnimation(node);
        }
      });
    }
  }

  function updateOopzIdleTimer() {
    var need =
      op.config.enabled &&
      op.state &&
      op.state.supported !== false &&
      op.state.connected &&
      op.state.voice &&
      op.config.inactiveMode === "dim" &&
      op.config.idleHide &&
      op.state.members.length > 0;
    if (need && !op.idleTimer) {
      op.idleTimer = setInterval(function () {
        renderOopzPanel();
      }, 1000);
    } else if (!need && op.idleTimer) {
      clearInterval(op.idleTimer);
      op.idleTimer = null;
    }
  }

  function applyOopzToastPlacement() {
    if (!els.oopzToasts) return;
    applyWidgetPlacement(els.oopzToasts, {
      anchor: op.config.toastAnchor,
      marginX: op.config.marginX,
      marginY: op.config.marginY,
      scale: op.config.scale,
      backgroundOpacity: op.config.toastOpacity,
    });
  }

  function removeOopzToast(node) {
    if (!node) return;
    stopOopzEnterAnimation(node);
    clearOopzMemberTimer(node);
    if (node.el.parentNode) node.el.parentNode.removeChild(node.el);
    op.toasts = op.toasts.filter(function (entry) {
      return entry !== node;
    });
    if (els.oopzToasts && op.toasts.length === 0) {
      els.oopzToasts.hidden = true;
      els.oopzToasts.style.width = "";
      els.oopzToasts.style.height = "";
      if (els.opToastList) {
        els.opToastList.style.width = "";
        els.opToastList.style.height = "";
      }
    } else {
      layoutOopzToasts();
    }
  }

  function closeOopzToast(node) {
    if (!node || node.closing) return;
    node.closing = true;
    stopOopzEnterAnimation(node);
    clearOopzMemberTimer(node);
    if (prefersReducedMotion()) {
      removeOopzToast(node);
      return;
    }
    node.el.classList.add("is-leaving");
    node.timer = setTimeout(function () {
      node.timer = null;
      if (node.closing) removeOopzToast(node);
    }, OP_EXIT_DELAY_MS);
  }

  function clearOopzToasts() {
    op.toasts.slice().forEach(function (node) {
      stopOopzEnterAnimation(node);
      clearOopzMemberTimer(node);
      if (node.el.parentNode) node.el.parentNode.removeChild(node.el);
    });
    op.toasts = [];
    if (els.oopzToasts) {
      els.oopzToasts.hidden = true;
      els.oopzToasts.style.width = "";
      els.oopzToasts.style.height = "";
    }
    if (els.opToastList) {
      els.opToastList.style.width = "";
      els.opToastList.style.height = "";
    }
  }

  function handleOopzToast(payload) {
    ensureDom();
    if (!op.config.enabled) return;
    if (op.state && op.state.supported === false) return;
    if (!payload || typeof payload !== "object") return;
    var action = payload.action;
    if (action !== "join" && action !== "leave") return;
    if (action === "join" && !op.config.joinToastEnabled) return;
    if (action === "leave" && !op.config.leaveToastEnabled) return;
    var rawMember =
      payload.member && typeof payload.member === "object"
        ? payload.member
        : null;
    if (!rawMember) return;
    var name =
      typeof rawMember.name === "string"
        ? rawMember.name.trim().slice(0, 80)
        : "";
    if (!name) return;
    var avatarUrl =
      typeof rawMember.avatarUrl === "string" &&
      /^\/api\/widgets\/oopz\/avatar\/[a-f0-9]{40}$/i.test(
        rawMember.avatarUrl,
      )
        ? rawMember.avatarUrl
        : "";
    var member = {
      key:
        typeof rawMember.key === "string" && rawMember.key
          ? rawMember.key
          : name,
      name: name,
      avatarUrl: avatarUrl,
      talking: false,
      muted: false,
    };

    while (op.toasts.length >= op.config.toastMaxVisible) {
      removeOopzToast(op.toasts[0]);
    }

    var node = createOopzCardNode(action);
    node.member = member;
    updateOopzCardDisplay(node, member, op.config, action);
    node.el.style.transition = "none";
    if (els.opToastList) els.opToastList.appendChild(node.el);
    op.toasts.push(node);
    applyOopzToastPlacement();
    if (els.oopzToasts) els.oopzToasts.hidden = false;
    layoutOopzToasts();
    void node.el.offsetWidth;
    node.el.style.transition = "";
    startOopzEnterAnimation(node);

    node.timer = setTimeout(
      function () {
        node.timer = null;
        closeOopzToast(node);
      },
      op.config.toastDuration * 1000,
    );
  }

  function renderOopz() {
    if (!els.oopz) return;
    applyWidgetPlacement(els.oopz, op.config);
    applyOopzToastPlacement();
    if (!op.config.enabled || (op.state && op.state.supported === false)) {
      clearOopzPanel();
      clearOopzToasts();
      updateOopzIdleTimer();
      return;
    }
    renderOopzPanel();
    updateOopzIdleTimer();
    op.toasts.forEach(function (node) {
      updateOopzCardDisplay(node, node.member, op.config, node.action);
    });
    if (els.oopzToasts) els.oopzToasts.hidden = op.toasts.length === 0;
    layoutOopzToasts();
  }

  /* ---------------- 配置入口 ---------------- */

  function setConfig(widgets) {
    ensureDom();
    if (!els.layer) return;
    initialized = true;
    var previousNpSignature = nowPlayingSignature;
    var previousTodoSignature = todoSignature;
    var previousStatusCardsSignature = statusCardsSignature;
    var previousOopzSignature = oopzSignature;
    var previousNpConfig = np.config;

    widgetConfig = utils.normalizeWidgets(widgets);
    todoSignature = JSON.stringify(widgetConfig.todo);
    nowPlayingSignature = JSON.stringify(widgetConfig.nowPlaying);
    statusCardsSignature = JSON.stringify(widgetConfig.statusCards);
    oopzSignature = JSON.stringify(widgetConfig.oopz);
    op.config = widgetConfig.oopz;
    np.config = widgetConfig.nowPlaying;

    if (todoSignature !== previousTodoSignature) {
      todo.pageIndex = 0;
      todo.pageCount = 1;
      renderTodo({ reason: "config" });
    }

    var oopzChanged = oopzSignature !== previousOopzSignature;
    if (oopzChanged) updateOopzSelfMuted();

    if (
      statusCardsSignature !== previousStatusCardsSignature ||
      oopzChanged
    ) {
      renderStatusCards(widgetConfig.statusCards);
    }

    if (oopzChanged) {
      renderOopz();
    }

    var nowPlayingChanged = nowPlayingSignature !== previousNpSignature;
    if (nowPlayingChanged) {
      configureNowPlaying(previousNpConfig);
    } else {
      applyNowPlayingPlacement(els.np, np.config);
      renderNowPlayingVisibility();
      if (np.config.enabled) {
        ensureNowPlayingUpdates();
      }
    }

    if (np.pendingState) {
      var pendingState = np.pendingState;
      np.pendingState = null;
      handleLiveNowPlaying(pendingState);
    }
  }

  function init() {
    isPreview = /[?&]preview=1(?:&|$)/.test(global.location.search || "");
    global.addEventListener("pagehide", function () {
      clearTodoPageTimer();
      clearTodoLayoutTimer();
      clearTodoHideTimers();
      clearTodoConfettiDelay();
      stopTodoConfetti();
      clearStatusCardTimers();
      if (op.idleTimer) {
        clearInterval(op.idleTimer);
        op.idleTimer = null;
      }
      clearOopzToasts();
      Object.keys(op.panel.nodes).forEach(function (key) {
        stopOopzEnterAnimation(op.panel.nodes[key]);
        clearOopzMemberTimer(op.panel.nodes[key]);
      });
    });
    global.addEventListener("message", function (event) {
      if (event.origin !== global.location.origin) return;
      var data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "obs-widget-demo-track") {
        handleDemoTrack();
      }
    });
    global.addEventListener("resize", scheduleOopzLayout);
  }

  var api = {
    init: init,
    setConfig: setConfig,
    handleNowPlayingState: function (state) {
      handleLiveNowPlaying(state);
    },
    handleOopzState: function (state) {
      handleOopzState(state);
    },
    handleOopzToast: function (payload) {
      handleOopzToast(payload);
    },
    setEventStreamConnected: function (connected) {
      var wasConnected = np.streamConnected;
      np.streamConnected = !!connected;
      if (wasConnected && !np.streamConnected && np.config.enabled) {
        fetchNowPlayingState();
      }
    },
  };

  global.SceneWidgets = api;
  init();
})(typeof window !== "undefined" ? window : globalThis);
