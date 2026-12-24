/**
 * 场景小组件公共配置工具
 * 配置页、场景页与预览页共用同一套默认值与归一化规则。
 */
(function (global) {
  "use strict";

  var ANCHORS = ["top-left", "top-right", "bottom-left", "bottom-right"];
  var TODO_SHOW_MODES = ["keep", "hide"];
  var NOW_PLAYING_MODES = ["popup", "flyout", "always", "strip"];
  var NOW_PLAYING_FLYOUT_DIRECTIONS = ["vertical", "horizontal"];
  var NOW_PLAYING_FLYOUT_TRIGGERS = ["both", "playing", "paused"];
  var NOW_PLAYING_SCROLL_PRESETS = ["calm", "standard", "brisk"];
  var NOW_PLAYING_PROVIDERS = ["system"];
  var DANMAKU_PROVIDERS = ["blivechat"];
  var DANMAKU_DEFAULT_URL = "ws://127.0.0.1:12450/api/chat";

  function clampNumber(value, fallback, min, max) {
    var number = Number(value);
    if (!isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function normalizeBoolean(value, fallback) {
    return typeof value === "boolean" ? value : fallback;
  }

  function normalizeText(value, fallback, maxLength) {
    if (typeof value !== "string") return fallback;
    var text = value.trim();
    if (!text) return fallback;
    return text.slice(0, maxLength);
  }

  function normalizeAnchor(value, fallback) {
    return ANCHORS.indexOf(value) >= 0 ? value : fallback;
  }

  function createWidgetId(prefix) {
    try {
      if (global.crypto && typeof global.crypto.randomUUID === "function") {
        return prefix + "_" + global.crypto.randomUUID();
      }
    } catch (error) {
      // ignore and fall back
    }
    return (
      prefix +
      "_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 10)
    );
  }

  function createDefaultTodoWidget() {
    return {
      enabled: false,
      title: "今日计划",
      items: [],
      showCompleted: "keep",
      showProgress: true,
      completedToBottom: true,
      confetti: true,
      maxVisible: 6,
      pageDuration: 8,
      anchor: "top-right",
      marginX: 20,
      marginY: 20,
      scale: 1,
      backgroundOpacity: 100,
    };
  }

  function createDefaultNowPlayingWidget() {
    return {
      enabled: false,
      provider: "system",
      mode: "popup",
      popupDuration: 8,
      flyoutDirection: "vertical",
      flyoutPlaybackTrigger: "both",
      pauseAutoHide: true,
      pauseHideDelay: 20,
      scrollPreset: "calm",
      expandedScrollPreset: "brisk",
      showControls: true,
      controls: {
        prev: true,
        play: true,
        next: true,
      },
      anchor: "bottom-left",
      marginX: 20,
      marginY: 20,
      scale: 1,
      backgroundOpacity: 70,
      expandedBackgroundOpacity: 100,
    };
  }

  function createDefaultDanmakuWidget() {
    return {
      enabled: false,
      provider: "blivechat",
      blivechatUrl: DANMAKU_DEFAULT_URL,
      roomId: "",
      showGifts: true,
      showGuards: true,
      mergeGifts: true,
      showAvatar: true,
      maxVisible: 8,
      guardDuration: 10,
      giftDuration: 15,
      fontSize: 16,
      anchor: "top-right",
      marginX: 20,
      marginY: 20,
      scale: 1,
      backgroundOpacity: 90,
    };
  }

  function normalizeNowPlayingControls(raw, defaults) {
    var source = raw && typeof raw === "object" ? raw : {};
    return {
      prev: normalizeBoolean(source.prev, defaults.prev),
      play: normalizeBoolean(source.play, defaults.play),
      next: normalizeBoolean(source.next, defaults.next),
    };
  }

  function normalizeTodoWidget(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var defaults = createDefaultTodoWidget();
    var items = Array.isArray(source.items) ? source.items.slice(0, 100) : [];
    var seenIds = {};

    var normalizedItems = [];
    items.forEach(function (item) {
      if (!item || typeof item !== "object") return;
      var text = typeof item.text === "string" ? item.text.slice(0, 200) : "";
      var id =
        typeof item.id === "string" && item.id
          ? item.id.slice(0, 80)
          : createWidgetId("task");
      while (seenIds[id]) {
        id = createWidgetId("task");
      }
      seenIds[id] = true;
      normalizedItems.push({
        id: id,
        text: text,
        done: item.done === true,
      });
    });

    return {
      enabled: normalizeBoolean(source.enabled, defaults.enabled),
      title:
        typeof source.title === "string"
          ? source.title.slice(0, 60)
          : defaults.title,
      items: normalizedItems,
      showCompleted:
        TODO_SHOW_MODES.indexOf(source.showCompleted) >= 0
          ? source.showCompleted
          : defaults.showCompleted,
      showProgress: normalizeBoolean(source.showProgress, defaults.showProgress),
      completedToBottom: normalizeBoolean(
        source.completedToBottom,
        defaults.completedToBottom,
      ),
      confetti: normalizeBoolean(source.confetti, defaults.confetti),
      maxVisible: Math.round(
        clampNumber(source.maxVisible, defaults.maxVisible, 1, 10),
      ),
      pageDuration: Math.round(
        clampNumber(source.pageDuration, defaults.pageDuration, 3, 60),
      ),
      anchor: normalizeAnchor(source.anchor, defaults.anchor),
      marginX: Math.round(
        clampNumber(source.marginX, defaults.marginX, 0, 240),
      ),
      marginY: Math.round(
        clampNumber(source.marginY, defaults.marginY, 0, 240),
      ),
      scale: Math.round(
        clampNumber(source.scale, defaults.scale, 0.5, 2) * 100,
      ) / 100,
      backgroundOpacity: Math.round(
        clampNumber(
          source.backgroundOpacity,
          defaults.backgroundOpacity,
          0,
          100,
        ),
      ),
    };
  }

  function normalizeNowPlayingWidget(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var defaults = createDefaultNowPlayingWidget();
    var miniOpacity = Math.round(
      clampNumber(
        source.backgroundOpacity,
        defaults.backgroundOpacity,
        0,
        100,
      ),
    );
    // 旧配置没有展开态字段，继承原值以免升级后外观突变。
    var expandedOpacity = Math.round(
      clampNumber(
        source.expandedBackgroundOpacity,
        miniOpacity,
        0,
        100,
      ),
    );
    var legacyControls = normalizeNowPlayingControls(
      source.controls,
      defaults.controls,
    );
    var legacyAnyVisible =
      legacyControls.prev || legacyControls.play || legacyControls.next;
    var showControls = normalizeBoolean(source.showControls, legacyAnyVisible);

    return {
      enabled: normalizeBoolean(source.enabled, defaults.enabled),
      provider:
        NOW_PLAYING_PROVIDERS.indexOf(source.provider) >= 0
          ? source.provider
          : defaults.provider,
      mode:
        NOW_PLAYING_MODES.indexOf(source.mode) >= 0
          ? source.mode
          : defaults.mode,
      popupDuration: Math.round(
        clampNumber(source.popupDuration, defaults.popupDuration, 2, 30),
      ),
      flyoutDirection:
        NOW_PLAYING_FLYOUT_DIRECTIONS.indexOf(source.flyoutDirection) >= 0
          ? source.flyoutDirection
          : defaults.flyoutDirection,
      flyoutPlaybackTrigger:
        NOW_PLAYING_FLYOUT_TRIGGERS.indexOf(source.flyoutPlaybackTrigger) >= 0
          ? source.flyoutPlaybackTrigger
          : defaults.flyoutPlaybackTrigger,
      pauseAutoHide: normalizeBoolean(
        source.pauseAutoHide,
        defaults.pauseAutoHide,
      ),
      pauseHideDelay: Math.round(
        clampNumber(source.pauseHideDelay, defaults.pauseHideDelay, 3, 300),
      ),
      scrollPreset:
        NOW_PLAYING_SCROLL_PRESETS.indexOf(source.scrollPreset) >= 0
          ? source.scrollPreset
          : defaults.scrollPreset,
      expandedScrollPreset:
        NOW_PLAYING_SCROLL_PRESETS.indexOf(source.expandedScrollPreset) >= 0
          ? source.expandedScrollPreset
          : defaults.expandedScrollPreset,
      showControls: showControls,
      controls: {
        prev: showControls,
        play: showControls,
        next: showControls,
      },
      anchor: normalizeAnchor(source.anchor, defaults.anchor),
      marginX: Math.round(
        clampNumber(source.marginX, defaults.marginX, 0, 240),
      ),
      marginY: Math.round(
        clampNumber(source.marginY, defaults.marginY, 0, 240),
      ),
      scale: Math.round(
        clampNumber(source.scale, defaults.scale, 0.5, 2) * 100,
      ) / 100,
      backgroundOpacity: miniOpacity,
      expandedBackgroundOpacity: expandedOpacity,
    };
  }

  function normalizeDanmakuWidget(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var defaults = createDefaultDanmakuWidget();
    var rawUrl =
      typeof source.blivechatUrl === "string"
        ? source.blivechatUrl.trim().slice(0, 300)
        : "";
    var rawRoomId =
      typeof source.roomId === "string" || typeof source.roomId === "number"
        ? String(source.roomId)
        : "";
    var roomId = rawRoomId.replace(/\D/g, "").slice(0, 12);

    return {
      enabled: normalizeBoolean(source.enabled, defaults.enabled),
      provider:
        DANMAKU_PROVIDERS.indexOf(source.provider) >= 0
          ? source.provider
          : defaults.provider,
      blivechatUrl: rawUrl || defaults.blivechatUrl,
      roomId: roomId,
      showGifts: normalizeBoolean(source.showGifts, defaults.showGifts),
      showGuards: normalizeBoolean(source.showGuards, defaults.showGuards),
      mergeGifts: normalizeBoolean(source.mergeGifts, defaults.mergeGifts),
      showAvatar: normalizeBoolean(source.showAvatar, defaults.showAvatar),
      maxVisible: Math.round(
        clampNumber(source.maxVisible, defaults.maxVisible, 1, 20),
      ),
      guardDuration: Math.round(
        clampNumber(
          source.guardDuration !== undefined
            ? source.guardDuration
            : source.messageDuration,
          defaults.guardDuration,
          3,
          60,
        ),
      ),
      giftDuration: Math.round(
        clampNumber(source.giftDuration, defaults.giftDuration, 3, 120),
      ),
      fontSize: Math.round(
        clampNumber(source.fontSize, defaults.fontSize, 12, 28),
      ),
      anchor: normalizeAnchor(source.anchor, defaults.anchor),
      marginX: Math.round(
        clampNumber(source.marginX, defaults.marginX, 0, 240),
      ),
      marginY: Math.round(
        clampNumber(source.marginY, defaults.marginY, 0, 240),
      ),
      scale: Math.round(
        clampNumber(source.scale, defaults.scale, 0.5, 2) * 100,
      ) / 100,
      backgroundOpacity: Math.round(
        clampNumber(
          source.backgroundOpacity,
          defaults.backgroundOpacity,
          0,
          100,
        ),
      ),
    };
  }

  function createDefaultWidgets() {
    return {
      todo: createDefaultTodoWidget(),
      nowPlaying: createDefaultNowPlayingWidget(),
      danmaku: createDefaultDanmakuWidget(),
    };
  }

  function normalizeWidgets(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    return {
      todo: normalizeTodoWidget(source.todo),
      nowPlaying: normalizeNowPlayingWidget(source.nowPlaying),
      danmaku: normalizeDanmakuWidget(source.danmaku),
    };
  }

  var api = {
    ANCHORS: ANCHORS,
    TODO_SHOW_MODES: TODO_SHOW_MODES,
    NOW_PLAYING_MODES: NOW_PLAYING_MODES,
    NOW_PLAYING_SCROLL_PRESETS: NOW_PLAYING_SCROLL_PRESETS,
    NOW_PLAYING_PROVIDERS: NOW_PLAYING_PROVIDERS,
    DANMAKU_PROVIDERS: DANMAKU_PROVIDERS,
    DANMAKU_DEFAULT_URL: DANMAKU_DEFAULT_URL,
    createWidgetId: createWidgetId,
    createDefaultWidgets: createDefaultWidgets,
    createDefaultTodoWidget: createDefaultTodoWidget,
    createDefaultNowPlayingWidget: createDefaultNowPlayingWidget,
    createDefaultDanmakuWidget: createDefaultDanmakuWidget,
    normalizeWidgets: normalizeWidgets,
    normalizeTodoWidget: normalizeTodoWidget,
    normalizeNowPlayingWidget: normalizeNowPlayingWidget,
    normalizeDanmakuWidget: normalizeDanmakuWidget,
  };

  global.WidgetUtils = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
