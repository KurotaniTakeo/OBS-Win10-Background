/**
 * 场景小组件公共配置工具
 * 配置页、场景页与预览页共用同一套默认值与归一化规则。
 */
(function (global) {
  "use strict";

  var ANCHORS = ["top-left", "top-right", "bottom-left", "bottom-right"];
  var DANMAKU_ANCHORS = ANCHORS.concat([
    "top-center",
    "bottom-center",
    "center-left",
    "center-right",
  ]);
  var ANCHOR_LABELS = {
    "top-left": "左上角",
    "top-right": "右上角",
    "bottom-left": "左下角",
    "bottom-right": "右下角",
    "top-center": "正上方",
    "bottom-center": "正下方",
    "center-left": "正左侧",
    "center-right": "正右侧",
  };
  var WIDGET_IDS = ["nowPlaying", "danmaku", "oopz", "todo", "statusCards"];
  var WIDGET_LABELS = {
    todo: "待办清单",
    nowPlaying: "正在播放",
    danmaku: "直播弹幕",
    statusCards: "状态卡片",
    oopz: "语音面板",
  };
  var STATUS_CARD_MAX_CARDS = 8;
  var STATUS_CARD_TEXT_MAX_LENGTH = 16;
  var STATUS_CARD_DEFAULT_ICON = "&#xE946;";
  var STATUS_CARD_OOPZ_MUTE_ICON = "&#xF781;";
  var STATUS_CARD_OOPZ_MUTE_TEXT = "闭麦中";
  var OOPZ_NAME_MODES = ["full", "mask", "hidden"];
  var OOPZ_INACTIVE_MODES = ["dim", "hide"];
  var OOPZ_NAME_MASK = "***";
  var STATUS_CARD_PRESETS = [
    {
      id: "mute",
      label: "闭麦",
      icon: "&#xF781;",
      text: "闭麦中",
    },
    {
      id: "afk",
      label: "AFK",
      icon: "&#xE916;",
      text: "AFK",
    },
  ];
  var TODO_SHOW_MODES = ["keep", "hide"];
  var NOW_PLAYING_MODES = ["popup", "flyout", "always", "strip"];
  var NOW_PLAYING_FLYOUT_DIRECTIONS = ["vertical", "horizontal"];
  var NOW_PLAYING_FLYOUT_TRIGGERS = ["both", "playing", "paused"];
  var NOW_PLAYING_SCROLL_PRESETS = ["calm", "standard", "brisk"];
  var NOW_PLAYING_PROVIDERS = ["system"];
  var DANMAKU_PROVIDERS = ["blivechat"];
  var OOPZ_PROVIDERS = ["oopz"];
  var DANMAKU_DEFAULT_URL = "ws://127.0.0.1:12450/api/chat";
  var PLATFORM_LABELS = { win32: "Windows", darwin: "macOS", linux: "Linux" };

  function isOopzSupportedPlatform(platform) {
    return platform === "win32";
  }

  function getPlatformDisplayName(platform) {
    if (!platform) return "当前系统";
    return PLATFORM_LABELS[platform] || String(platform);
  }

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

  function normalizeDanmakuAnchor(value, fallback) {
    return DANMAKU_ANCHORS.indexOf(value) >= 0 ? value : fallback;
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
      useGlobal: false,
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
      useGlobal: false,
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
      useGlobal: false,
      provider: "blivechat",
      blivechatUrl: DANMAKU_DEFAULT_URL,
      roomId: "",
      showGifts: true,
      showGuards: true,
      mergeGifts: true,
      showAvatar: true,
      hideUsername: true,
      persistHistory: false,
      maxVisible: 8,
      chatDuration: 0,
      guardDuration: 10,
      giftDuration: 15,
      fontSize: 16,
      anchor: "top-right",
      marginX: 20,
      marginY: 20,
      scale: 1,
      backgroundOpacity: 90,
      toastOpacity: 90,
    };
  }

  function normalizeStatusCardIcon(value, fallback) {
    if (typeof value !== "string") return fallback;
    var trimmed = value.trim();
    var code = "";
    var entityMatch = trimmed.match(/^&#x([0-9A-Fa-f]{4,5});$/i);
    if (entityMatch) {
      code = entityMatch[1];
    } else {
      var plainMatch = trimmed.match(/^(?:U\+)?([0-9A-Fa-f]{4,5})$/i);
      if (plainMatch) {
        code = plainMatch[1];
      } else if (trimmed && Array.from(trimmed).length === 1) {
        var codePoint =
          typeof trimmed.codePointAt === "function" ? trimmed.codePointAt(0) : NaN;
        if (isFinite(codePoint)) {
          code = codePoint.toString(16);
        }
      }
    }
    if (!code) return fallback;
    var codePoint = parseInt(code, 16);
    if (!isFinite(codePoint) || codePoint < 0xe000 || codePoint > 0xf8ff) {
      return fallback;
    }
    return "&#x" + code.toUpperCase().padStart(4, "0") + ";";
  }

  function getStatusCardIconCode(value, fallback) {
    var normalized = normalizeStatusCardIcon(
      value,
      normalizeStatusCardIcon(fallback, "&#xE946;"),
    );
    var match = normalized.match(/^&#x([0-9A-Fa-f]{4,5});$/);
    return match ? match[1].toUpperCase() : "E946";
  }

  function createDefaultStatusCard() {
    return {
      id: createWidgetId("status"),
      icon: STATUS_CARD_DEFAULT_ICON,
      text: "状态",
      enabled: false,
    };
  }

  function createDefaultStatusCardsWidget() {
    return {
      useGlobal: false,
      anchor: "top-right",
      marginX: 20,
      marginY: 20,
      scale: 1,
      backgroundOpacity: 90,
      oopzMuteLink: false,
      oopzMuteLinkIcon: STATUS_CARD_OOPZ_MUTE_ICON,
      oopzMuteLinkText: STATUS_CARD_OOPZ_MUTE_TEXT,
      cards: [],
    };
  }

  function createDefaultOopzWidget() {
    return {
      enabled: false,
      useGlobal: false,
      provider: "oopz",
      selfName: "",
      showAvatar: true,
      nameMode: "full",
      inactiveMode: "dim",
      idleHide: true,
      idleTimeout: 60,
      joinToastEnabled: true,
      leaveToastEnabled: true,
      anchor: "top-left",
      toastAnchor: "top-center",
      marginX: 20,
      marginY: 20,
      scale: 1,
      backgroundOpacity: 85,
      toastOpacity: 90,
      toastDuration: 4,
      toastMaxVisible: 3,
    };
  }

  function normalizeOopzWidget(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var defaults = createDefaultOopzWidget();
    return {
      enabled: normalizeBoolean(source.enabled, defaults.enabled),
      useGlobal: normalizeBoolean(source.useGlobal, false),
      provider:
        OOPZ_PROVIDERS.indexOf(source.provider) >= 0
          ? source.provider
          : defaults.provider,
      selfName:
        typeof source.selfName === "string"
          ? source.selfName.trim().slice(0, 80)
          : defaults.selfName,
      showAvatar: normalizeBoolean(source.showAvatar, defaults.showAvatar),
      nameMode:
        OOPZ_NAME_MODES.indexOf(source.nameMode) >= 0
          ? source.nameMode
          : defaults.nameMode,
      inactiveMode:
        OOPZ_INACTIVE_MODES.indexOf(source.inactiveMode) >= 0
          ? source.inactiveMode
          : defaults.inactiveMode,
      idleHide: normalizeBoolean(source.idleHide, defaults.idleHide),
      idleTimeout: Math.round(
        clampNumber(source.idleTimeout, defaults.idleTimeout, 5, 3600),
      ),
      joinToastEnabled: normalizeBoolean(
        source.joinToastEnabled,
        defaults.joinToastEnabled,
      ),
      leaveToastEnabled: normalizeBoolean(
        source.leaveToastEnabled,
        defaults.leaveToastEnabled,
      ),
      anchor: normalizeAnchor(source.anchor, defaults.anchor),
      toastAnchor: normalizeDanmakuAnchor(
        source.toastAnchor,
        defaults.toastAnchor,
      ),
      marginX: Math.round(
        clampNumber(source.marginX, defaults.marginX, 0, 240),
      ),
      marginY: Math.round(
        clampNumber(source.marginY, defaults.marginY, 0, 240),
      ),
      scale:
        Math.round(clampNumber(source.scale, defaults.scale, 0.5, 2) * 100) /
        100,
      backgroundOpacity: Math.round(
        clampNumber(
          source.backgroundOpacity,
          defaults.backgroundOpacity,
          0,
          100,
        ),
      ),
      toastOpacity: Math.round(
        clampNumber(
          source.toastOpacity !== undefined
            ? source.toastOpacity
            : defaults.toastOpacity,
          defaults.toastOpacity,
          0,
          100,
        ),
      ),
      toastDuration: Math.round(
        clampNumber(source.toastDuration, defaults.toastDuration, 2, 15),
      ),
      toastMaxVisible: Math.round(
        clampNumber(source.toastMaxVisible, defaults.toastMaxVisible, 1, 6),
      ),
    };
  }

  function normalizeStatusCardsWidget(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var defaults = createDefaultStatusCardsWidget();
    var rawCards = Array.isArray(source.cards)
      ? source.cards.slice(0, STATUS_CARD_MAX_CARDS)
      : [];
    var seenIds = {};
    var cards = [];

    rawCards.forEach(function (card) {
      if (!card || typeof card !== "object") return;
      var id =
        typeof card.id === "string" && card.id
          ? card.id.slice(0, 80)
          : createWidgetId("status");
      while (seenIds[id]) {
        id = createWidgetId("status");
      }
      seenIds[id] = true;
      cards.push({
        id: id,
        icon: normalizeStatusCardIcon(card.icon, STATUS_CARD_DEFAULT_ICON),
        text:
          typeof card.text === "string"
            ? card.text.trim().slice(0, STATUS_CARD_TEXT_MAX_LENGTH)
            : "",
        enabled: card.enabled === true,
      });
    });

    return {
      useGlobal: normalizeBoolean(source.useGlobal, false),
      anchor: normalizeAnchor(source.anchor, defaults.anchor),
      marginX: Math.round(
        clampNumber(source.marginX, defaults.marginX, 0, 240),
      ),
      marginY: Math.round(
        clampNumber(source.marginY, defaults.marginY, 0, 240),
      ),
      scale:
        Math.round(clampNumber(source.scale, defaults.scale, 0.5, 2) * 100) /
        100,
      backgroundOpacity: Math.round(
        clampNumber(
          source.backgroundOpacity,
          defaults.backgroundOpacity,
          0,
          100,
        ),
      ),
      oopzMuteLink: normalizeBoolean(
        source.oopzMuteLink,
        defaults.oopzMuteLink,
      ),
      oopzMuteLinkIcon: normalizeStatusCardIcon(
        source.oopzMuteLinkIcon,
        STATUS_CARD_OOPZ_MUTE_ICON,
      ),
      oopzMuteLinkText:
        typeof source.oopzMuteLinkText === "string"
          ? source.oopzMuteLinkText.trim().slice(0, STATUS_CARD_TEXT_MAX_LENGTH)
          : STATUS_CARD_OOPZ_MUTE_TEXT,
      cards: cards,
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
      useGlobal: normalizeBoolean(source.useGlobal, false),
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
      useGlobal: normalizeBoolean(source.useGlobal, false),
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
      useGlobal: normalizeBoolean(source.useGlobal, false),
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
      hideUsername: normalizeBoolean(
        source.hideUsername,
        defaults.hideUsername,
      ),
      persistHistory: normalizeBoolean(
        source.persistHistory,
        defaults.persistHistory,
      ),
      maxVisible: Math.round(
        clampNumber(source.maxVisible, defaults.maxVisible, 1, 20),
      ),
      chatDuration: Math.round(
        clampNumber(source.chatDuration, defaults.chatDuration, 0, 3600),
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
      anchor: normalizeDanmakuAnchor(source.anchor, defaults.anchor),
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
      toastOpacity: Math.round(
        clampNumber(
          source.toastOpacity !== undefined
            ? source.toastOpacity
            : source.backgroundOpacity,
          defaults.toastOpacity,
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
      statusCards: createDefaultStatusCardsWidget(),
      oopz: createDefaultOopzWidget(),
    };
  }

  function normalizeWidgets(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    return {
      todo: normalizeTodoWidget(source.todo),
      nowPlaying: normalizeNowPlayingWidget(source.nowPlaying),
      danmaku: normalizeDanmakuWidget(source.danmaku),
      statusCards: normalizeStatusCardsWidget(source.statusCards),
      oopz: normalizeOopzWidget(source.oopz),
    };
  }

  function normalizeWidgetById(id, raw) {
    switch (id) {
      case "todo":
        return normalizeTodoWidget(raw);
      case "nowPlaying":
        return normalizeNowPlayingWidget(raw);
      case "danmaku":
        return normalizeDanmakuWidget(raw);
      case "statusCards":
        return normalizeStatusCardsWidget(raw);
      case "oopz":
        return normalizeOopzWidget(raw);
      default:
        return raw && typeof raw === "object" ? raw : {};
    }
  }

  /**
   * 提取可写入全局设置的组件字段：去掉 useGlobal；带启用开关的组件去掉 enabled。
   */
  function stripWidgetForGlobal(id, widget) {
    var normalized = normalizeWidgetById(id, widget || {});
    var copy = JSON.parse(JSON.stringify(normalized));
    delete copy.useGlobal;
    if (id !== "statusCards") delete copy.enabled;
    return copy;
  }

  /**
   * 归一化全局组件设置：只保留全局层字段，缺失组件使用内置默认值。
   */
  function normalizeGlobalWidgets(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var defaults = createDefaultWidgets();
    return {
      todo: stripWidgetForGlobal("todo", source.todo || defaults.todo),
      nowPlaying: stripWidgetForGlobal(
        "nowPlaying",
        source.nowPlaying || defaults.nowPlaying,
      ),
      danmaku: stripWidgetForGlobal("danmaku", source.danmaku || defaults.danmaku),
      statusCards: stripWidgetForGlobal(
        "statusCards",
        source.statusCards || defaults.statusCards,
      ),
      oopz: stripWidgetForGlobal("oopz", source.oopz || defaults.oopz),
    };
  }

  /**
   * 解析单个组件的生效设置：开启 useGlobal 时使用全局层，并保留档案的启用状态。
   */
  function resolveWidget(id, profileWidget, globalWidget) {
    var profile = normalizeWidgetById(id, profileWidget);
    if (profile.useGlobal !== true) return profile;
    var globalPart = normalizeWidgetById(id, globalWidget || {});
    var merged = JSON.parse(JSON.stringify(globalPart));
    merged.useGlobal = true;
    if (id !== "statusCards") merged.enabled = profile.enabled === true;
    return normalizeWidgetById(id, merged);
  }

  function resolveWidgets(rawWidgets, rawGlobalWidgets) {
    var source = rawWidgets && typeof rawWidgets === "object" ? rawWidgets : {};
    var globalWidgets = normalizeGlobalWidgets(rawGlobalWidgets);
    return {
      todo: resolveWidget("todo", source.todo, globalWidgets.todo),
      nowPlaying: resolveWidget(
        "nowPlaying",
        source.nowPlaying,
        globalWidgets.nowPlaying,
      ),
      danmaku: resolveWidget("danmaku", source.danmaku, globalWidgets.danmaku),
      statusCards: resolveWidget(
        "statusCards",
        source.statusCards,
        globalWidgets.statusCards,
      ),
      oopz: resolveWidget("oopz", source.oopz, globalWidgets.oopz),
    };
  }

  function isWidgetActive(widgets, id) {
    if (id === "statusCards") {
      return (
        widgets.statusCards.oopzMuteLink === true ||
        widgets.statusCards.cards.some(function (card) {
          return card.enabled;
        })
      );
    }
    return !!(widgets[id] && widgets[id].enabled);
  }

  /**
   * 返回每个小组件与哪些已启用小组件同处一个角落。
   * 仅依据启用状态与 anchor，不计算实际像素碰撞。
   */
  function getOverlapConflicts(raw) {
    var widgets = normalizeWidgets(raw);
    var conflicts = {};
    WIDGET_IDS.forEach(function (id) {
      conflicts[id] = [];
    });
    for (var i = 0; i < WIDGET_IDS.length; i += 1) {
      for (var j = i + 1; j < WIDGET_IDS.length; j += 1) {
        var a = WIDGET_IDS[i];
        var b = WIDGET_IDS[j];
        if (!isWidgetActive(widgets, a) || !isWidgetActive(widgets, b)) {
          continue;
        }
        if (widgets[a].anchor !== widgets[b].anchor) continue;
        conflicts[a].push({ id: b, label: WIDGET_LABELS[b] });
        conflicts[b].push({ id: a, label: WIDGET_LABELS[a] });
      }
    }
    return conflicts;
  }

  var api = {
    ANCHORS: ANCHORS,
    DANMAKU_ANCHORS: DANMAKU_ANCHORS,
    ANCHOR_LABELS: ANCHOR_LABELS,
    WIDGET_IDS: WIDGET_IDS,
    WIDGET_LABELS: WIDGET_LABELS,
    STATUS_CARD_MAX_CARDS: STATUS_CARD_MAX_CARDS,
    STATUS_CARD_TEXT_MAX_LENGTH: STATUS_CARD_TEXT_MAX_LENGTH,
    STATUS_CARD_DEFAULT_ICON: STATUS_CARD_DEFAULT_ICON,
    STATUS_CARD_OOPZ_MUTE_ICON: STATUS_CARD_OOPZ_MUTE_ICON,
    STATUS_CARD_OOPZ_MUTE_TEXT: STATUS_CARD_OOPZ_MUTE_TEXT,
    STATUS_CARD_PRESETS: STATUS_CARD_PRESETS,
    OOPZ_NAME_MODES: OOPZ_NAME_MODES,
    OOPZ_INACTIVE_MODES: OOPZ_INACTIVE_MODES,
    OOPZ_NAME_MASK: OOPZ_NAME_MASK,
    normalizeStatusCardIcon: normalizeStatusCardIcon,
    getStatusCardIconCode: getStatusCardIconCode,
    getOverlapConflicts: getOverlapConflicts,
    TODO_SHOW_MODES: TODO_SHOW_MODES,
    NOW_PLAYING_MODES: NOW_PLAYING_MODES,
    NOW_PLAYING_SCROLL_PRESETS: NOW_PLAYING_SCROLL_PRESETS,
    NOW_PLAYING_PROVIDERS: NOW_PLAYING_PROVIDERS,
    DANMAKU_PROVIDERS: DANMAKU_PROVIDERS,
    OOPZ_PROVIDERS: OOPZ_PROVIDERS,
    DANMAKU_DEFAULT_URL: DANMAKU_DEFAULT_URL,
    isOopzSupportedPlatform: isOopzSupportedPlatform,
    getPlatformDisplayName: getPlatformDisplayName,
    createWidgetId: createWidgetId,
    createDefaultWidgets: createDefaultWidgets,
    createDefaultTodoWidget: createDefaultTodoWidget,
    createDefaultNowPlayingWidget: createDefaultNowPlayingWidget,
    createDefaultDanmakuWidget: createDefaultDanmakuWidget,
    createDefaultStatusCard: createDefaultStatusCard,
    createDefaultStatusCardsWidget: createDefaultStatusCardsWidget,
    createDefaultOopzWidget: createDefaultOopzWidget,
    normalizeWidgets: normalizeWidgets,
    normalizeWidgetById: normalizeWidgetById,
    normalizeGlobalWidgets: normalizeGlobalWidgets,
    resolveWidget: resolveWidget,
    resolveWidgets: resolveWidgets,
    stripWidgetForGlobal: stripWidgetForGlobal,
    normalizeTodoWidget: normalizeTodoWidget,
    normalizeNowPlayingWidget: normalizeNowPlayingWidget,
    normalizeDanmakuWidget: normalizeDanmakuWidget,
    normalizeStatusCardsWidget: normalizeStatusCardsWidget,
    normalizeOopzWidget: normalizeOopzWidget,
  };

  global.WidgetUtils = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
