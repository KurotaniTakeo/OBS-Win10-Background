/**
 * 场景页小组件：Todolist 与 Now Playing
 * 仅负责展示；数据来自当前配置档案与本地 Now Playing 服务。
 */
(function (global) {
  "use strict";

  var utils = global.WidgetUtils;
  if (!utils) {
    console.warn("WidgetUtils 未加载，场景小组件不可用");
    return;
  }

  var widgetConfig = utils.createDefaultWidgets();
  var todoSignature = "";
  var nowPlayingSignature = "";
  var initialized = false;
  var isPreview = false;

  var els = {};
  var todo = {
    pageIndex: 0,
    pageCount: 1,
    pageTimer: null,
  };

  var np = {
    config: utils.createDefaultNowPlayingWidget(),
    source: null,
    pollTimer: null,
    collapseTimer: null,
    marqueeTimer: null,
    demoExpireTimer: null,
    lastState: null,
    liveState: null,
    activeTrackId: null,
    activeArtworkUrl: null,
    initialized: false,
    expanded: false,
    demoActive: false,
    demoUntil: 0,
    demoCounter: 0,
    sourceWanted: false,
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
      '  <section class="tw-card">' +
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
      '    <div class="np-card-clip" id="np-card-clip">' +
      '      <section class="np-card" aria-hidden="true">' +
      '        <div class="np-main">' +
      '          <div class="np-controls">' +
      '            <span class="np-control">&#xE892;</span>' +
      '            <span class="np-control np-control--primary" id="np-play-icon">&#xE769;</span>' +
      '            <span class="np-control">&#xE893;</span>' +
      "          </div>" +
      '          <div class="np-title-viewport">' +
      '            <div class="np-title-track" id="np-title-track">' +
      '              <span class="np-title" id="np-title"></span>' +
      "            </div>" +
      "          </div>" +
      '          <div class="np-artist" id="np-artist"></div>' +
      "        </div>" +
      '        <div class="np-cover">' +
      '          <img class="np-cover-img" id="np-cover-img" alt="" />' +
      '          <span class="np-cover-fallback" id="np-cover-fallback">&#xE90B;</span>' +
      "        </div>" +
      "      </section>" +
      "    </div>" +
      '    <div class="np-strip" aria-hidden="true">' +
      '      <div class="np-disc" id="np-disc">' +
      '        <img class="np-disc-img" id="np-disc-img" alt="" />' +
      '        <span class="np-disc-fallback" id="np-disc-fallback">&#xE90B;</span>' +
      "      </div>" +
      "    </div>" +
      "  </div>" +
      "</div>";

    els.todo = document.getElementById("widget-todo");
    els.twHeader = document.getElementById("tw-header");
    els.twTitle = document.getElementById("tw-title");
    els.twProgress = document.getElementById("tw-progress");
    els.twList = document.getElementById("tw-list");
    els.twFooter = document.getElementById("tw-footer");
    els.twPage = document.getElementById("tw-page");

    els.np = document.getElementById("widget-now-playing");
    els.npShell = document.getElementById("np-shell");
    els.npCardClip = document.getElementById("np-card-clip");
    els.npPlayIcon = document.getElementById("np-play-icon");
    els.npTitleTrack = document.getElementById("np-title-track");
    els.npTitle = document.getElementById("np-title");
    els.npArtist = document.getElementById("np-artist");
    els.npCoverImg = document.getElementById("np-cover-img");
    els.npCoverFallback = document.getElementById("np-cover-fallback");
    els.npDisc = document.getElementById("np-disc");
    els.npDiscImg = document.getElementById("np-disc-img");
    els.npDiscFallback = document.getElementById("np-disc-fallback");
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

  /* ---------------- Todolist ---------------- */

  function clearTodoPageTimer() {
    if (todo.pageTimer) {
      clearInterval(todo.pageTimer);
      todo.pageTimer = null;
    }
  }

  function renderTodo() {
    if (!els.todo) return;
    var config = widgetConfig.todo;
    els.todo.hidden = !config.enabled;
    applyWidgetPlacement(els.todo, config);
    if (!config.enabled) {
      clearTodoPageTimer();
      return;
    }

    var allItems = config.items.filter(function (item) {
      return item && typeof item.text === "string" && item.text.trim();
    });
    var visibleItems =
      config.showCompleted === "hide"
        ? allItems.filter(function (item) {
            return !item.done;
          })
        : allItems;
    var doneCount = allItems.filter(function (item) {
      return item.done;
    }).length;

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
      allItems.length > 0 ? doneCount + " / " + allItems.length : "";

    clearElement(els.twList);
    var start = todo.pageIndex * maxVisible;
    var pageItems = visibleItems.slice(start, start + maxVisible);

    if (pageItems.length === 0) {
      var empty = document.createElement("li");
      empty.className = "tw-empty";
      empty.textContent =
        allItems.length > 0 ? "计划已全部完成" : "暂无计划";
      els.twList.appendChild(empty);
    } else {
      pageItems.forEach(function (item) {
        var li = document.createElement("li");
        li.className = "tw-item" + (item.done ? " is-done" : "");

        var checkbox = document.createElement("span");
        checkbox.className =
          "w10-checkbox w10-checkbox--static" +
          (item.done ? " w10-checkbox--checked" : "");
        var box = document.createElement("span");
        box.className = "w10-checkbox__box";
        box.setAttribute("aria-hidden", "true");
        checkbox.appendChild(box);

        var text = document.createElement("span");
        text.className = "tw-text";
        text.textContent = item.text;

        li.appendChild(checkbox);
        li.appendChild(text);
        els.twList.appendChild(li);
      });
    }

    els.twFooter.hidden = pageCount <= 1;
    els.twPage.textContent =
      pageCount > 1 ? todo.pageIndex + 1 + " / " + pageCount : "";

    clearTodoPageTimer();
    if (pageCount > 1 && config.enabled) {
      todo.pageTimer = setInterval(function () {
        todo.pageIndex = (todo.pageIndex + 1) % todo.pageCount;
        renderTodo();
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
    img.onload = function () {
      img.hidden = false;
      fallback.hidden = true;
    };
    img.onerror = function () {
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
    settleArtwork(els.npCoverImg, els.npCoverFallback, state.artworkUrl);
    settleArtwork(els.npDiscImg, els.npDiscFallback, state.artworkUrl);
  }

  function stopMarquee() {
    if (np.marqueeTimer) {
      clearTimeout(np.marqueeTimer);
      np.marqueeTimer = null;
    }
    els.npTitleTrack.classList.remove("is-scrolling");
    els.npTitleTrack.style.removeProperty("--np-marquee-distance");
    els.npTitleTrack.style.removeProperty("--np-marquee-duration");
  }

  function startMarquee(onMeasured) {
    stopMarquee();
    if (!np.expanded || np.config.mode === "strip") {
      if (typeof onMeasured === "function") onMeasured(0);
      return;
    }

    // 等待布局与字体稳定后再测量
    np.marqueeTimer = setTimeout(function () {
      np.marqueeTimer = null;
      if (!np.expanded) {
        if (typeof onMeasured === "function") onMeasured(0);
        return;
      }
      var viewportWidth = els.npTitleTrack.parentElement
        ? els.npTitleTrack.parentElement.clientWidth
        : 0;
      var contentWidth = els.npTitle.scrollWidth;
      var overflow = contentWidth - viewportWidth;
      if (overflow <= 4) {
        if (typeof onMeasured === "function") onMeasured(0);
        return;
      }

      var distance = Math.ceil(overflow + 8);
      var scrollTime = Math.max(1200, (distance / 80) * 1000);
      var totalDuration = Math.max(1800, 1200 + scrollTime);
      els.npTitleTrack.style.setProperty(
        "--np-marquee-distance",
        distance + "px",
      );
      els.npTitleTrack.style.setProperty(
        "--np-marquee-duration",
        Math.round(totalDuration) + "ms",
      );
      // 强制重排以重新触发一次性滚动
      void els.npTitleTrack.offsetWidth;
      els.npTitleTrack.classList.add("is-scrolling");
      np.lastMarqueeDuration = Math.round(totalDuration);
      if (typeof onMeasured === "function") {
        onMeasured(np.lastMarqueeDuration);
      }
    }, 60);
  }

  function updatePlaybackState(state) {
    var playing = state && state.playbackStatus === "Playing";
    els.npShell.classList.toggle("is-paused", !playing);
    els.npDisc.classList.toggle("is-playing", !!playing);
    els.npPlayIcon.innerHTML = playing ? "&#xE769;" : "&#xE768;";
  }

  function applyExpanded(expanded) {
    np.expanded = !!expanded;
    els.npShell.classList.toggle("is-expanded", np.expanded);
    if (!np.expanded) {
      stopMarquee();
      if (np.collapseTimer) {
        clearTimeout(np.collapseTimer);
        np.collapseTimer = null;
      }
    }
  }

  function scheduleCollapse(extraDelay) {
    if (np.collapseTimer) {
      clearTimeout(np.collapseTimer);
      np.collapseTimer = null;
    }
    if (np.config.mode !== "popup") return;
    var dwellMs = np.config.popupDuration * 1000;
    var requiredMs = dwellMs;
    if (extraDelay) {
      // 给标题留出完整滚动一遍 + 收尾停留的时间
      requiredMs = Math.max(dwellMs, extraDelay + 900);
    }
    np.collapseTimer = setTimeout(function () {
      np.collapseTimer = null;
      applyExpanded(false);
    }, requiredMs);
  }

  function showPopupForTrack() {
    applyExpanded(true);
    startMarquee(function (marqueeDuration) {
      if (!np.expanded || np.config.mode !== "popup") return;
      scheduleCollapse(marqueeDuration || 0);
    });
  }

  function renderNowPlayingVisibility() {
    if (!els.np) return;
    var enabled = np.config.enabled || np.demoActive;
    var state = np.lastState;
    var active = enabled && state && state.available;
    els.np.hidden = !active;
    if (!active) {
      applyExpanded(false);
      stopMarquee();
      els.npDisc.classList.remove("is-playing");
      return;
    }

    els.npShell.classList.toggle("is-mode-popup", np.config.mode === "popup");
    els.npShell.classList.toggle("is-mode-always", np.config.mode === "always");
    els.npShell.classList.toggle("is-mode-strip", np.config.mode === "strip");
    if (np.config.mode === "always") {
      applyExpanded(true);
    } else if (np.config.mode === "strip") {
      applyExpanded(false);
    }
    updatePlaybackState(state);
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
      clearNowPlayingTimers();
      renderNowPlayingVisibility();
      return;
    }

    if (np.demoActive && !opts.demo) return;

    var previousTrackId = np.activeTrackId;
    var isNewTrack = nextState.trackId !== previousTrackId;
    var wasInitialized = np.initialized;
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
      settleArtwork(els.npCoverImg, els.npCoverFallback, artworkUrl);
      settleArtwork(els.npDiscImg, els.npDiscFallback, artworkUrl);
    }
    var enabled = np.config.enabled || np.demoActive;
    renderNowPlayingVisibility();
    if (!enabled || !np.lastState || !np.lastState.available) return;

    updatePlaybackState(nextState);
    if (!isNewTrack) return;

    if (np.config.mode === "always") {
      applyExpanded(true);
      if (opts.allowMarquee !== false) startMarquee();
      return;
    }

    if (np.config.mode === "strip") {
      applyExpanded(false);
      return;
    }

    // popup 模式：首次进入页面只显示收起条，之后换歌才弹出
    if (opts.initial === true || !wasInitialized) {
      applyExpanded(false);
      return;
    }

    showPopupForTrack();
  }

  function handleLiveNowPlaying(state) {
    np.liveState = state;
    if (np.demoActive) return;
    np.lastState = state;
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
      if (!np.config.enabled) return;
      if (np.source && np.source.readyState === 1) return;
      fetchNowPlayingState();
    }, 2500);
  }

  function connectNowPlaying() {
    if ((!np.config.enabled && !widgetConfig.todo.enabled) || np.sourceWanted) {
      return;
    }
    np.sourceWanted = true;
    startFallbackPolling();
    if (np.config.enabled) fetchNowPlayingState();

    if (typeof global.EventSource !== "function") return;
    try {
      var source = new global.EventSource(
        getApiBase() + "/api/widgets/events",
      );
      np.source = source;
      source.addEventListener("now-playing", function (event) {
        try {
          handleLiveNowPlaying(JSON.parse(event.data));
        } catch (error) {
          // ignore malformed event
        }
      });
      source.addEventListener("config-updated", function () {
        if (isPreview) return;
        if (typeof api.onConfigUpdated === "function") {
          api.onConfigUpdated();
        }
      });
    } catch (error) {
      np.source = null;
    }
  }

  function disconnectNowPlaying() {
    np.sourceWanted = false;
    if (np.source) {
      try {
        np.source.close();
      } catch (error) {
        // ignore
      }
      np.source = null;
    }
  }

  function configureNowPlaying(reapply) {
    applyWidgetPlacement(els.np, np.config);
    if (np.config.enabled || widgetConfig.todo.enabled) {
      connectNowPlaying();
    } else if (!np.demoActive) {
      disconnectNowPlaying();
    }
    if (reapply && np.lastState) {
      stopMarquee();
      np.activeTrackId = null;
      np.initialized = false;
      applyNowPlayingState(np.lastState, { initial: true });
    } else {
      renderNowPlayingVisibility();
    }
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
    if (np.config.mode === "popup") {
      applyExpanded(false);
    }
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
      (np.config.mode === "popup" ? np.config.popupDuration + 5 : 9) * 1000;
    np.demoExpireTimer = setTimeout(function () {
      np.demoExpireTimer = null;
      np.demoActive = false;
      np.activeTrackId = null;
      np.initialized = false;
      stopMarquee();
      applyExpanded(false);
      if (np.config.enabled) {
        connectNowPlaying();
        if (np.liveState) {
          np.lastState = np.liveState;
          applyNowPlayingState(np.liveState, { initial: true });
        } else {
          np.lastState = null;
          renderNowPlayingVisibility();
        }
        fetchNowPlayingState();
      } else {
        renderNowPlayingVisibility();
      }
    }, stayMs);
  }

  /* ---------------- 配置入口 ---------------- */

  function setConfig(widgets) {
    ensureDom();
    if (!els.layer) return;
    initialized = true;
    var previousNpSignature = nowPlayingSignature;
    var previousTodoSignature = todoSignature;

    widgetConfig = utils.normalizeWidgets(widgets);
    todoSignature = JSON.stringify(widgetConfig.todo);
    nowPlayingSignature = JSON.stringify(widgetConfig.nowPlaying);
    np.config = widgetConfig.nowPlaying;

    if (todoSignature !== previousTodoSignature) {
      todo.pageIndex = 0;
      todo.pageCount = 1;
      renderTodo();
    }

    var nowPlayingChanged = nowPlayingSignature !== previousNpSignature;
    if (nowPlayingChanged) {
      configureNowPlaying(true);
    } else {
      applyWidgetPlacement(els.np, np.config);
      renderNowPlayingVisibility();
      if (widgetConfig.todo.enabled || np.config.enabled) {
        connectNowPlaying();
      } else if (!np.demoActive) {
        disconnectNowPlaying();
      }
    }
  }

  function init() {
    isPreview = /[?&]preview=1(?:&|$)/.test(global.location.search || "");
    global.addEventListener("message", function (event) {
      if (event.origin !== global.location.origin) return;
      var data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "obs-widget-demo-track") {
        handleDemoTrack();
      }
    });
  }

  var api = {
    init: init,
    setConfig: setConfig,
    onConfigUpdated: null,
  };

  global.SceneWidgets = api;
  init();
})(typeof window !== "undefined" ? window : globalThis);
