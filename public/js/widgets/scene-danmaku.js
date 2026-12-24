/**
 * 场景页弹幕评论栏
 * 普通弹幕使用紧凑单行条，长消息展开完整显示，仅在空间不足时折叠；
 * 礼物、上舰与醒目留言使用 Toast 卡片，按各自时长显示。
 * 数据来源与协议接入由后端 Provider 负责。
 */
(function (global) {
  "use strict";

  var log = global.ObsLog.scope("scene-danmaku");
  var utils = global.WidgetUtils;
  if (!utils) {
    log.warn("WidgetUtils 未加载，弹幕评论栏不可用");
    return;
  }

  var GUARD_NAMES = { 1: "总督", 2: "提督", 3: "舰长" };
  var MAX_SEEN_IDS = 400;
  var EXIT_DURATION_MS = 260;
  var DEMO_STAGGER_MS = 650;
  var DEMO_HOLD_MS = 1800;
  var DEMO_EXIT_STAGGER_MS = 140;
  var DEMO_SUPER_CHAT_DURATION_SEC = 12;
  var DEFAULT_SUPER_CHAT_DURATION_SEC = 60;
  var HIDDEN_USERNAME = "***";

  var config = utils.createDefaultDanmakuWidget();
  var els = {};
  var pinnedEntries = [];
  var featuredEntries = [];
  var streamEntries = [];
  var seenIds = new Map();
  var cleanupTimer = null;
  var demoTimers = [];
  var demoActive = false;
  var demoAutoHideAt = 0;
  var demoSeq = 0;
  var messageSeq = 0;
  var stackHeight = 0;
  var pendingHistory = null;
  var replaying = false;
  var currentProfileId = "";
  var layoutFrame = null;
  var stackResizeObserver = null;

  function now() {
    return Date.now();
  }

  function prefersReducedMotion() {
    try {
      return !!(
        global.matchMedia &&
        global.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch (error) {
      return false;
    }
  }

  function getApiBase() {
    if (global.location && /^https?:$/.test(global.location.protocol)) {
      return global.location.origin;
    }
    return "http://localhost:18080";
  }

  function ensureDom() {
    if (els.root) return;
    var layer = document.getElementById("widget-layer");
    if (!layer) return;
    var root = document.getElementById("widget-danmaku");
    if (!root) {
      root = document.createElement("div");
      root.className = "scene-widget dm-widget";
      root.id = "widget-danmaku";
      root.hidden = true;
      root.innerHTML = '<div class="dm-stack" id="dm-stack"></div>';
      layer.appendChild(root);
    }
    els.layer = layer;
    els.root = root;
    els.stack = document.getElementById("dm-stack");
    if (!stackResizeObserver && typeof global.ResizeObserver === "function") {
      stackResizeObserver = new global.ResizeObserver(function () {
        if (!els.root || !els.layer) return;
        updateStackMetrics();
        if (!els.root.hidden) {
          layoutStack();
          trimChatOverflow();
        }
      });
      stackResizeObserver.observe(layer);
    }
  }

  function applyPlacement() {
    if (!els.root) return;
    var isRight = config.anchor.indexOf("right") >= 0;
    els.root.dataset.anchor = config.anchor;
    els.root.style.setProperty("--widget-margin-x", config.marginX + "px");
    els.root.style.setProperty("--widget-margin-y", config.marginY + "px");
    els.root.style.setProperty("--widget-scale", String(config.scale));
    els.root.style.setProperty("--dm-slide-sign", isRight ? "1" : "-1");
    els.root.style.setProperty(
      "--dm-opacity",
      (config.backgroundOpacity / 100).toFixed(2),
    );
    els.root.style.setProperty(
      "--dm-toast-opacity",
      (config.toastOpacity / 100).toFixed(2),
    );
    els.root.style.setProperty("--dm-font-size", config.fontSize + "px");
    updateStackMetrics();
  }

  function clearElement(element) {
    while (element && element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function clearDemoTimers() {
    demoTimers.forEach(function (timer) {
      clearTimeout(timer);
    });
    demoTimers = [];
  }

  function getAllEntries() {
    return pinnedEntries.concat(featuredEntries, streamEntries);
  }

  function splitUsernameChars(name) {
    var text = String(name || "");
    try {
      if (
        typeof Intl !== "undefined" &&
        typeof Intl.Segmenter === "function"
      ) {
        var segmenter = new Intl.Segmenter(undefined, {
          granularity: "grapheme",
        });
        return Array.from(segmenter.segment(text), function (item) {
          return item.segment;
        });
      }
    } catch (error) {
      // 回退到按码点拆分
    }
    return Array.from(text);
  }

  function formatUsername(name) {
    if (!config.hideUsername) return name;
    var chars = splitUsernameChars(name);
    if (!chars.length) return HIDDEN_USERNAME;
    if (chars.length === 1) return chars[0] + "***";
    return chars[0] + "***" + chars[chars.length - 1];
  }

  function applyNameDisplay() {
    getAllEntries().forEach(function (entry) {
      if (!entry.el || !entry.data || !entry.data.user) return;
      var nameEl = entry.el.querySelector(".dm-name");
      if (nameEl) nameEl.textContent = formatUsername(entry.data.user.name);
    });
  }

  function applyAvatarDisplay() {
    getAllEntries().forEach(function (entry) {
      if (!entry.el || !entry.data || !entry.data.user) return;
      var existing = entry.el.querySelector(".dm-avatar");
      if (!config.showAvatar) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        return;
      }
      if (!existing && config.showAvatar) {
        var avatar = createAvatar(entry.data.user, isChatEntry(entry));
        if (avatar) {
          var header = entry.el.querySelector(".dm-toast-header");
          if (header) header.insertBefore(avatar, header.firstChild);
          else entry.el.insertBefore(avatar, entry.el.firstChild);
        }
      }
    });
  }

  function removeEntriesByKind(kind) {
    getAllEntries()
      .filter(function (entry) {
        return (
          entry &&
          !entry.leaving &&
          entry.data &&
          entry.data.kind === kind
        );
      })
      .forEach(function (entry) {
        removeEntry(entry, false);
      });
  }

  function updateDurationForKind(kind, durationSec) {
    var durationMs = durationSec * 1000;
    var current = now();
    getAllEntries().forEach(function (entry) {
      if (
        !entry ||
        entry.leaving ||
        !entry.el ||
        !entry.data ||
        entry.data.kind !== kind ||
        typeof entry.expiresAt !== "number"
      ) {
        return;
      }
      var base = entry.durationBaseAt || entry.createdAt || current;
      entry.expiresAt = base + durationMs;
      if (entry.expiresAt <= current) {
        removeEntry(entry, false);
        return;
      }
      resetProgress(entry.el, durationMs, Math.max(0, current - base));
    });
  }

  function scheduleLayout() {
    if (!els.root || els.root.hidden) return;
    if (layoutFrame) return;
    var schedule =
      typeof global.requestAnimationFrame === "function"
        ? global.requestAnimationFrame.bind(global)
        : function (fn) {
            return setTimeout(fn, 16);
          };
    layoutFrame = schedule(function () {
      layoutFrame = null;
      if (!els.root || els.root.hidden || !els.stack) return;
      layoutStack();
      trimChatOverflow();
    });
  }

  function sortEntriesByTime() {
    var lists = [pinnedEntries, featuredEntries, streamEntries];
    lists.forEach(function (list) {
      list.sort(function (a, b) {
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
    });
  }

  function clearAll() {
    getAllEntries().forEach(function (entry) {
      if (entry._exitTimer) {
        clearTimeout(entry._exitTimer);
        entry._exitTimer = null;
      }
    });
    clearDemoTimers();
    pinnedEntries = [];
    featuredEntries = [];
    streamEntries = [];
    seenIds.clear();
    if (els.stack) clearElement(els.stack);
  }

  function stopCleanupTimer() {
    if (cleanupTimer) {
      clearInterval(cleanupTimer);
      cleanupTimer = null;
    }
  }

  function ensureCleanupTimer() {
    if (cleanupTimer) return;
    cleanupTimer = setInterval(cleanup, 300);
  }

  function renderVisibility() {
    if (!els.root) return;
    var visible = config.enabled || demoActive;
    els.root.hidden = !visible;
    if (visible) {
      ensureCleanupTimer();
    } else {
      stopCleanupTimer();
      clearAll();
    }
  }

  /* ---------------- Toast 堆叠布局 ---------------- */

  function getSceneScale() {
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

  function isBottomAnchor() {
    return config.anchor.indexOf("bottom") === 0;
  }

  function isVerticallyCenteredAnchor() {
    return config.anchor.indexOf("center-") === 0;
  }

  function isChatEntry(entry) {
    return !!(entry && entry.data && entry.data.kind === "chat");
  }

  function updateStackMetrics() {
    if (!els.root || !els.stack || !els.layer) return;
    var sceneScale = getSceneScale();
    var layerHeight = els.layer.clientHeight || 0;
    var marginY = config.marginY * sceneScale;
    var availableVisual = Math.max(0, layerHeight - marginY * 2);
    stackHeight = availableVisual / (config.scale || 1);
    els.root.style.height = stackHeight + "px";
    els.stack.style.height = stackHeight + "px";
  }

  function getStackGaps() {
    var sceneScale = getSceneScale();
    return { chat: 4 * sceneScale, block: 8 * sceneScale };
  }

  function computeActiveLayoutHeight() {
    var gaps = getStackGaps();
    var entries = getAllEntries().filter(function (entry) {
      return !entry.leaving;
    });
    var total = 0;
    var previous = null;
    entries.forEach(function (entry) {
      var gap = 0;
      if (previous) {
        gap =
          isChatEntry(previous) && isChatEntry(entry)
            ? gaps.chat
            : gaps.block;
      }
      total += gap + (entry.el ? entry.el.offsetHeight : 0);
      previous = entry;
    });
    return total;
  }

  /**
   * 与配置页 Toast 的 updateNotificationPositions 一致：
   * 按顺序为每张卡片计算显式 top；已有卡片通过 CSS top 过渡平滑移动。
   * 正在退场的卡片仍保留在队列和占位中，直到退场结束后才移除并触发补位。
   */
  function layoutStack() {
    if (!els.stack) return;
    var entries = getAllEntries();
    var gaps = getStackGaps();
    var heights = [];
    var total = 0;
    var previous = null;

    entries.forEach(function (entry) {
      var height = entry.el ? entry.el.offsetHeight : 0;
      heights.push(height);
      var gap = 0;
      if (previous) {
        gap =
          isChatEntry(previous) && isChatEntry(entry)
            ? gaps.chat
            : gaps.block;
      }
      total += gap + height;
      previous = entry;
    });

    var top = isVerticallyCenteredAnchor()
      ? (stackHeight - total) / 2
      : isBottomAnchor()
        ? stackHeight - total
        : 0;
    previous = null;
    entries.forEach(function (entry, index) {
      var gap = 0;
      if (previous) {
        gap =
          isChatEntry(previous) && isChatEntry(entry)
            ? gaps.chat
            : gaps.block;
      }
      top += gap;
      if (entry.el) entry.el.style.top = top.toFixed(2) + "px";
      top += heights[index];
      previous = entry;
    });
  }

  function trimChatOverflow() {
    if (!els.stack) return;
    var activeChats = streamEntries.filter(function (entry) {
      return !entry.leaving;
    });
    while (activeChats.length > config.maxVisible) {
      var victim = activeChats.shift();
      if (victim) removeEntry(victim, replaying);
    }
    if (stackHeight <= 0) return;
    var guard = 0;
    var changed = false;
    while (guard < 100) {
      guard += 1;
      if (computeActiveLayoutHeight() <= stackHeight + 0.5) break;
      var expanded = null;
      for (var e = 0; e < streamEntries.length; e += 1) {
        var candidate = streamEntries[e];
        if (!candidate.leaving && candidate.expanded) {
          expanded = candidate;
          break;
        }
      }
      if (expanded) {
        collapseChatEntry(expanded);
        changed = true;
        continue;
      }
      var oldest = null;
      for (var i = 0; i < streamEntries.length; i += 1) {
        if (!streamEntries[i].leaving) {
          oldest = streamEntries[i];
          break;
        }
      }
      if (!oldest) break;
      removeEntry(oldest, replaying);
    }
    if (changed) layoutStack();
  }

  function appendEntry(entry, list) {
    if (!els.stack || !entry || !entry.el) return;
    entry.el.style.transition = "none";
    els.stack.appendChild(entry.el);
    entry.el.style.top = "0px";
    list.push(entry);
    layoutStack();
    void entry.el.offsetWidth;
    entry.el.style.transition = "";
  }

  function removeEntryFromLists(entry) {
    var lists = [pinnedEntries, featuredEntries, streamEntries];
    for (var i = 0; i < lists.length; i += 1) {
      var index = lists[i].indexOf(entry);
      if (index >= 0) {
        lists[i].splice(index, 1);
        return true;
      }
    }
    return false;
  }

  function finalizeExit(entry) {
    entry._exitTimer = null;
    var el = entry.el;
    if (el && el.parentNode) el.parentNode.removeChild(el);
    if (removeEntryFromLists(entry)) {
      layoutStack();
      trimChatOverflow();
    }
  }

  /**
   * 退场时先保留原有占位并播放收回动画；动画结束后才移除并重新布局补位。
   */
  function removeEntry(entry, immediate) {
    if (!entry || !entry.el) return;
    if (immediate || prefersReducedMotion()) {
      if (entry._exitTimer) {
        clearTimeout(entry._exitTimer);
        entry._exitTimer = null;
      }
      var el = entry.el;
      if (el && el.parentNode) el.parentNode.removeChild(el);
      if (removeEntryFromLists(entry)) {
        layoutStack();
        trimChatOverflow();
      }
      return;
    }
    if (entry.leaving) return;
    entry.leaving = true;
    entry.el.classList.remove("is-entering");
    entry.el.classList.add("is-leaving");
    entry._exitTimer = setTimeout(function () {
      entry._exitTimer = null;
      finalizeExit(entry);
    }, EXIT_DURATION_MS);
  }

  /* ---------------- 数据归一化 ---------------- */

  function normalizeId(value, fallback) {
    var text =
      typeof value === "string" || typeof value === "number"
        ? String(value).trim()
        : "";
    return text.slice(0, 120) || fallback;
  }

  function normalizeText(value, fallback, maxLength) {
    if (typeof value !== "string" && typeof value !== "number") {
      return fallback;
    }
    var text = String(value).trim();
    if (!text) return fallback;
    return maxLength ? text.slice(0, maxLength) : text;
  }

  function normalizeNumber(value, fallback) {
    var number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function safeImageUrl(value) {
    if (typeof value !== "string" || !value) return "";
    try {
      var parsed = new URL(value, getApiBase());
      return parsed.protocol === "http:" || parsed.protocol === "https:"
        ? parsed.toString()
        : "";
    } catch (error) {
      return "";
    }
  }

  function normalizeEvent(raw) {
    if (!raw || typeof raw !== "object") return null;
    var kind = raw.kind;
    if (
      kind !== "chat" &&
      kind !== "gift" &&
      kind !== "guard" &&
      kind !== "superchat" &&
      kind !== "superchat-delete" &&
      kind !== "translation"
    ) {
      return null;
    }
    var id = normalizeId(raw.id, "msg_" + now() + "_" + ++messageSeq);
    if (kind === "translation") {
      return {
        kind: kind,
        id: id,
        translation: normalizeText(raw.translation, "", 2000),
        provider: raw.provider || "",
      };
    }
    if (kind === "superchat-delete") {
      return {
        kind: kind,
        id: id,
        ids: Array.isArray(raw.ids)
          ? raw.ids.map(function (item) { return String(item); }).slice(0, 50)
          : [],
        provider: raw.provider || "",
      };
    }
    var userSource = raw.user && typeof raw.user === "object" ? raw.user : {};
    var contentSource =
      raw.content && typeof raw.content === "object" ? raw.content : {};
    var user = {
      name: normalizeText(userSource.name, "匿名用户", 80),
      uid: normalizeText(userSource.uid, "", 80),
      type: Math.max(0, Math.round(Number(userSource.type) || 0)),
      guardLevel: Math.max(0, Math.round(Number(userSource.guardLevel) || 0)),
      medalName: normalizeText(userSource.medalName, "", 40),
      medalLevel: Math.max(0, Math.round(Number(userSource.medalLevel) || 0)),
      avatarUrl: safeImageUrl(userSource.avatarUrl || ""),
    };
    var content = {
      text: normalizeText(contentSource.text, "", 2000),
      translation: normalizeText(contentSource.translation, "", 2000),
      emoteUrl: safeImageUrl(contentSource.emoteUrl || ""),
    };
    var receivedAt = Number(raw.receivedAt);
    var event = {
      kind: kind,
      id: id,
      provider: raw.provider || "",
      user: user,
      content: content,
      isDemo: raw.isDemo === true,
      receivedAt:
        Number.isFinite(receivedAt) && receivedAt > 0 ? receivedAt : 0,
    };
    if (kind === "gift") {
      var giftSource =
        raw.gift && typeof raw.gift === "object" ? raw.gift : {};
      var num = Math.max(1, Math.round(Number(giftSource.num) || 1));
      event.gift = {
        name: normalizeText(giftSource.name, "礼物", 60),
        num: num,
        totalCoin: Math.max(0, normalizeNumber(giftSource.totalCoin, 0)),
        totalFreeCoin: Math.max(0, normalizeNumber(giftSource.totalFreeCoin, 0)),
      };
      if (!event.content.text) {
        event.content.text = "赠送 " + event.gift.name + " ×" + event.gift.num;
      }
    } else if (kind === "guard") {
      var guardSource =
        raw.guard && typeof raw.guard === "object" ? raw.guard : {};
      event.guard = {
        level: Math.max(1, Math.round(Number(guardSource.level) || 3)),
        name: normalizeText(guardSource.name, "大航海", 20),
        months: Math.max(0, Math.round(Number(guardSource.months) || 0)),
        unit: normalizeText(guardSource.unit, "月", 8),
      };
      if (!event.content.text) {
        event.content.text =
          "开通 " +
          event.guard.name +
          (event.guard.months > 0
            ? " ×" + event.guard.months + event.guard.unit
            : "");
      }
    } else if (kind === "superchat") {
      var price = Number(raw.price);
      event.price = Number.isFinite(price) && price > 0 ? price : 0;
      var durationSec = Number(raw.durationSec);
      event.durationSec =
        Number.isFinite(durationSec) && durationSec > 0
          ? Math.min(86400, Math.round(durationSec))
          : DEFAULT_SUPER_CHAT_DURATION_SEC;
    }
    return event;
  }

  function rememberId(id) {
    if (!id) return false;
    if (seenIds.has(id)) return true;
    seenIds.set(id, true);
    while (seenIds.size > MAX_SEEN_IDS) {
      var firstKey = seenIds.keys().next().value;
      seenIds.delete(firstKey);
    }
    return false;
  }

  /* ---------------- DOM 构建 ---------------- */

  function createBadge(text, modifier) {
    var badge = document.createElement("span");
    badge.className = "dm-badge" + (modifier ? " dm-badge--" + modifier : "");
    badge.textContent = text;
    return badge;
  }

  function appendUserBadges(container, user, extraBadges) {
    if (user.type === 3) {
      container.appendChild(createBadge("主播", "owner"));
    } else if (user.type === 2) {
      container.appendChild(createBadge("房管", "admin"));
    }
    if (user.guardLevel > 0 && GUARD_NAMES[user.guardLevel]) {
      container.appendChild(createBadge(GUARD_NAMES[user.guardLevel], "guard"));
    }
    if (user.medalName && user.medalLevel > 0) {
      container.appendChild(
        createBadge(user.medalName + " " + user.medalLevel, "medal"),
      );
    }
    (extraBadges || []).forEach(function (item) {
      if (!item) return;
      container.appendChild(createBadge(item.text, item.modifier));
    });
  }

  function createAvatarPlaceholder(compact) {
    var placeholder = document.createElement("span");
    placeholder.className =
      "dm-avatar dm-avatar--placeholder" +
      (compact ? " dm-avatar--compact" : "");
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.textContent = "\uE77B";
    return placeholder;
  }

  function createAvatar(user, compact) {
    if (!config.showAvatar) return null;
    if (!user || !user.avatarUrl) return createAvatarPlaceholder(compact);
    var img = document.createElement("img");
    img.className = "dm-avatar" + (compact ? " dm-avatar--compact" : "");
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.loading = "lazy";
    img.addEventListener("load", scheduleLayout);
    img.addEventListener("error", function () {
      if (!img.parentNode) return;
      img.parentNode.replaceChild(createAvatarPlaceholder(compact), img);
      scheduleLayout();
    });
    img.src = user.avatarUrl;
    return img;
  }

  function createEmoteImage(url, altText, compact) {
    var img = document.createElement("img");
    img.className = "dm-emote" + (compact ? " dm-emote--compact" : "");
    img.alt = altText || "表情";
    img.referrerPolicy = "no-referrer";
    img.loading = "lazy";
    img.addEventListener("load", scheduleLayout);
    img.src = url;
    return img;
  }

  function appendFullContent(container, content) {
    if (content.emoteUrl) {
      var img = createEmoteImage(content.emoteUrl, content.text, false);
      img.addEventListener("error", function () {
        if (!img.parentNode) return;
        var fallback = document.createElement("span");
        fallback.textContent = content.text || "[表情]";
        img.parentNode.replaceChild(fallback, img);
        scheduleLayout();
      });
      container.appendChild(img);
      if (content.text && content.text !== img.alt) {
        var caption = document.createElement("span");
        caption.className = "dm-emote-caption";
        caption.textContent = content.text;
        container.appendChild(caption);
      }
    } else {
      var text = document.createElement("span");
      text.className = "dm-text";
      text.textContent = content.text || "（空消息）";
      container.appendChild(text);
    }
    if (content.translation) {
      var translation = document.createElement("div");
      translation.className = "dm-translation";
      translation.textContent = content.translation;
      container.appendChild(translation);
    }
  }

  function buildChatContent(content) {
    var container = document.createElement("div");
    container.className = "dm-content dm-chat-content";
    if (content.emoteUrl) {
      var img = createEmoteImage(content.emoteUrl, content.text, true);
      img.addEventListener("error", function () {
        if (!img.parentNode) return;
        var fallback = document.createElement("span");
        fallback.className = "dm-text";
        fallback.textContent = content.text || "[表情]";
        img.parentNode.replaceChild(fallback, img);
        scheduleLayout();
      });
      container.appendChild(img);
      if (content.text && content.text !== img.alt) {
        var caption = document.createElement("span");
        caption.className = "dm-text";
        caption.textContent = content.text;
        container.appendChild(caption);
      }
    } else {
      var text = document.createElement("span");
      text.className = "dm-text";
      text.textContent = content.text || "（空消息）";
      container.appendChild(text);
    }
    if (content.translation) {
      var translation = document.createElement("span");
      translation.className = "dm-translation dm-translation--inline";
      translation.textContent = content.translation;
      container.appendChild(translation);
    }
    return container;
  }

  function applyProgressTiming(bar, durationMs, elapsedMs) {
    if (!bar) return;
    bar.style.setProperty("--dm-duration", Math.max(0, durationMs) + "ms");
    var elapsed = Math.max(0, Number(elapsedMs) || 0);
    bar.style.setProperty(
      "--dm-delay",
      elapsed > 0 ? "-" + Math.round(elapsed) + "ms" : "0ms",
    );
  }

  function createProgress(durationMs, elapsedMs) {
    var track = document.createElement("div");
    track.className = "dm-progress";
    var bar = document.createElement("span");
    bar.className = "dm-progress-bar";
    applyProgressTiming(bar, durationMs, elapsedMs);
    track.appendChild(bar);
    return track;
  }

  function resetProgress(card, durationMs, elapsedMs) {
    if (!card) return;
    var bar = card.querySelector(".dm-progress-bar");
    if (!bar) return;
    bar.style.animation = "none";
    applyProgressTiming(bar, durationMs, elapsedMs);
    void bar.offsetWidth;
    bar.style.animation = "";
  }

  function formatPrice(price) {
    var number = Number(price) || 0;
    return Number.isInteger(number) ? String(number) : number.toFixed(2);
  }

  function markEntering(card) {
    card.classList.add("is-entering");
    var cleanup = function (event) {
      if (
        event &&
        event.animationName &&
        event.animationName !== "widget-toast-in"
      ) {
        return;
      }
      card.classList.remove("is-entering");
      card.removeEventListener("animationend", cleanup);
    };
    card.addEventListener("animationend", cleanup);
    setTimeout(cleanup, 320);
  }

  function buildChatRow(event, replay) {
    var card = document.createElement("article");
    card.className = "dm-card dm-chat dm-card--chat";
    card.dataset.messageId = event.id;
    if (!replay) markEntering(card);

    var avatar = createAvatar(event.user, true);
    if (avatar) card.appendChild(avatar);

    var body = document.createElement("div");
    body.className = "dm-chat-body";

    var meta = document.createElement("div");
    meta.className = "dm-chat-meta";
    var name = document.createElement("span");
    name.className = "dm-name";
    name.textContent = formatUsername(event.user.name);
    meta.appendChild(name);
    appendUserBadges(meta, event.user);
    body.appendChild(meta);

    body.appendChild(buildChatContent(event.content));
    card.appendChild(body);
    return card;
  }

  function isChatContentOverflowing(card) {
    if (!card) return false;
    var targets = card.querySelectorAll(
      ".dm-chat-content .dm-text, .dm-chat-content .dm-translation--inline",
    );
    for (var i = 0; i < targets.length; i += 1) {
      if (targets[i].scrollWidth > targets[i].clientWidth + 1) return true;
    }
    var content = card.querySelector(".dm-chat-content");
    return !!content && content.scrollWidth > content.clientWidth + 1;
  }

  function expandChatEntry(entry) {
    if (!entry || !entry.el || entry.expanded) return false;
    var card = entry.el;
    card.classList.add("is-expanded");
    var clipped =
      card.scrollHeight > card.clientHeight + 1 ||
      (stackHeight > 0 && card.offsetHeight > stackHeight + 0.5);
    if (clipped) {
      card.classList.remove("is-expanded");
      return false;
    }
    entry.expanded = true;
    return true;
  }

  function collapseChatEntry(entry) {
    if (!entry) return false;
    if (entry.el) entry.el.classList.remove("is-expanded");
    var wasExpanded = entry.expanded === true;
    entry.expanded = false;
    return wasExpanded;
  }

  function getToastTitle(event) {
    if (event.kind === "gift") {
      return "赠送 " + event.gift.name + " ×" + event.gift.num;
    }
    if (event.kind === "guard") {
      var guardText = String(event.content.text || "").trim();
      if (guardText) return guardText;
      return (
        "开通 " +
        event.guard.name +
        (event.guard.months > 0
          ? " ×" + event.guard.months + event.guard.unit
          : "")
      );
    }
    if (event.kind === "superchat") return "醒目留言";
    return String(event.content.text || "");
  }

  function buildToastCard(event, durationMs, options) {
    var opts = options || {};
    var card = document.createElement("article");
    card.className = "dm-card dm-card--" + event.kind;
    card.dataset.messageId = event.id;
    if (!opts.replay) markEntering(card);

    var header = document.createElement("div");
    header.className = "dm-toast-header";
    var avatar = createAvatar(event.user, false);
    if (avatar) header.appendChild(avatar);

    var meta = document.createElement("div");
    meta.className = "dm-meta";
    var name = document.createElement("span");
    name.className = "dm-name";
    name.textContent = formatUsername(event.user.name);
    meta.appendChild(name);

    var extraBadges = [];
    if (event.kind === "gift") {
      extraBadges.push({ text: "礼物", modifier: "gift" });
    } else if (event.kind === "superchat") {
      extraBadges.push({
        text: "¥" + formatPrice(event.price),
        modifier: "superchat",
      });
    }
    appendUserBadges(meta, event.user, extraBadges);
    header.appendChild(meta);

    var actions = document.createElement("div");
    actions.className = "dm-toast-actions";
    actions.setAttribute("aria-hidden", "true");
    var menu = document.createElement("span");
    menu.className = "dm-toast-action dm-toast-menu";
    menu.textContent = "\u22EF";
    var close = document.createElement("span");
    close.className = "dm-toast-action dm-toast-close";
    close.textContent = "\u2715";
    actions.appendChild(menu);
    actions.appendChild(close);
    header.appendChild(actions);
    card.appendChild(header);

    var body = document.createElement("div");
    body.className = "dm-body";
    var title = document.createElement("div");
    title.className = "dm-title";
    title.textContent = getToastTitle(event);
    body.appendChild(title);

    if (event.kind === "superchat") {
      var content = document.createElement("div");
      content.className = "dm-content";
      appendFullContent(content, event.content);
      body.appendChild(content);
    } else if (event.content && event.content.translation) {
      var translation = document.createElement("div");
      translation.className = "dm-translation";
      translation.textContent = event.content.translation;
      body.appendChild(translation);
    }
    card.appendChild(body);
    card.appendChild(createProgress(durationMs, opts.elapsedMs || 0));
    return card;
  }

  /* ---------------- 消息入列与容量限制 ---------------- */

  function addChat(event, createdAt, replay) {
    var at = createdAt || now();
    if (
      replay &&
      config.chatDuration > 0 &&
      at + config.chatDuration * 1000 <= now()
    ) {
      return;
    }
    var card = buildChatRow(event, replay);
    var entry = {
      data: event,
      el: card,
      createdAt: at,
      isDemo: event.isDemo === true,
    };
    appendEntry(entry, streamEntries);
    if (isChatContentOverflowing(card) && expandChatEntry(entry)) {
      layoutStack();
    }
    trimChatOverflow();
  }

  function addGift(event, createdAt, replay) {
    var at = createdAt || now();
    var durationMs = config.giftDuration * 1000;
    var expiresAt = at + durationMs;
    if (expiresAt <= now()) return;
    var key = [event.user.uid || event.user.name, event.gift.name].join("|");
    if (config.mergeGifts) {
      for (var i = featuredEntries.length - 1; i >= 0; i -= 1) {
        var existing = featuredEntries[i];
        if (
          existing.data.kind === "gift" &&
          existing.giftKey === key &&
          !existing.leaving &&
          existing.el &&
          existing.el.parentNode &&
          existing.expiresAt > at
        ) {
          existing.data.gift.num += event.gift.num;
          var textContent =
            "赠送 " + existing.data.gift.name + " ×" + existing.data.gift.num;
          existing.data.content.text = textContent;
          var text =
            existing.el.querySelector(".dm-title") ||
            existing.el.querySelector(".dm-content .dm-text");
          if (text) text.textContent = textContent;
          existing.expiresAt = expiresAt;
          existing.durationBaseAt = at;
          resetProgress(
            existing.el,
            durationMs,
            Math.max(0, now() - at),
          );
          existing.el.classList.remove("is-bumped");
          void existing.el.offsetWidth;
          existing.el.classList.add("is-bumped");
          layoutStack();
          return;
        }
      }
    }
    var elapsedMs = Math.max(0, now() - at);
    var card = buildToastCard(event, durationMs, {
      replay: replay,
      elapsedMs: elapsedMs,
    });
    appendEntry(
      {
        data: event,
        el: card,
        createdAt: at,
        expiresAt: expiresAt,
        durationBaseAt: at,
        giftKey: key,
        isDemo: event.isDemo === true,
      },
      featuredEntries,
    );
    trimChatOverflow();
  }

  function addGuard(event, createdAt, replay) {
    var at = createdAt || now();
    var durationMs = config.guardDuration * 1000;
    var expiresAt = at + durationMs;
    if (expiresAt <= now()) return;
    var card = buildToastCard(event, durationMs, {
      replay: replay,
      elapsedMs: Math.max(0, now() - at),
    });
    appendEntry(
      {
        data: event,
        el: card,
        createdAt: at,
        expiresAt: expiresAt,
        durationBaseAt: at,
        isDemo: event.isDemo === true,
      },
      featuredEntries,
    );
    trimChatOverflow();
  }

  function addPinnedSuperChat(event, createdAt, replay) {
    var at = createdAt || now();
    var durationMs = event.durationSec * 1000;
    var expiresAt = at + durationMs;
    if (expiresAt <= now()) return;
    var card = buildToastCard(event, durationMs, {
      replay: replay,
      elapsedMs: Math.max(0, now() - at),
    });
    appendEntry(
      {
        data: event,
        el: card,
        createdAt: at,
        expiresAt: expiresAt,
        isDemo: event.isDemo === true,
      },
      pinnedEntries,
    );
    trimChatOverflow();
  }

  function deleteSuperChats(ids) {
    if (!ids || !ids.length) return;
    var idSet = new Set(ids.map(function (id) { return String(id); }));
    pinnedEntries.slice().forEach(function (entry) {
      if (idSet.has(entry.data.id) && !entry.leaving) {
        removeEntry(entry, false);
      }
    });
  }

  function updateTranslation(event) {
    var lists = [pinnedEntries, featuredEntries, streamEntries];
    for (var listIndex = 0; listIndex < lists.length; listIndex += 1) {
      var list = lists[listIndex];
      for (var i = 0; i < list.length; i += 1) {
        var entry = list[i];
        if (!entry.el || entry.data.id !== event.id) continue;
        entry.data.content.translation = event.translation;
        var content =
          entry.el.querySelector(".dm-content") ||
          entry.el.querySelector(".dm-body");
        if (!content) continue;
        var translationEl = content.querySelector(".dm-translation");
        if (!event.translation) {
          if (translationEl) translationEl.remove();
          layoutStack();
          return;
        }
        if (!translationEl) {
          translationEl = document.createElement(
            entry.data.kind === "chat" ? "span" : "div",
          );
          translationEl.className =
            entry.data.kind === "chat"
              ? "dm-translation dm-translation--inline"
              : "dm-translation";
          content.appendChild(translationEl);
        }
        translationEl.textContent = event.translation;
        layoutStack();
        return;
      }
    }
  }

  function ingest(rawEvent, options) {
    if (!els.stack) return;
    var opts = options || {};
    var replay = opts.replay === true;
    var event = normalizeEvent(rawEvent);
    if (!event) return;

    if (event.kind === "translation") {
      updateTranslation(event);
      return;
    }
    if (event.kind === "superchat-delete") {
      deleteSuperChats(event.ids);
      return;
    }
    if (event.kind === "gift" && !config.showGifts) return;
    if (event.kind === "guard" && !config.showGuards) return;
    if (rememberId(event.id)) return;

    var at = replay && event.receivedAt > 0 ? event.receivedAt : now();
    if (event.kind === "chat") {
      addChat(event, at, replay);
    } else if (event.kind === "gift") {
      addGift(event, at, replay);
    } else if (event.kind === "guard") {
      addGuard(event, at, replay);
    } else if (event.kind === "superchat") {
      addPinnedSuperChat(event, at, replay);
    }
  }

  function cleanupList(list, current) {
    list.slice().forEach(function (entry) {
      if (entry.leaving) return;
      if (entry.expiresAt > current) return;
      removeEntry(entry, false);
    });
  }

  function cleanupChats(current) {
    if (config.chatDuration <= 0) return;
    var ttlMs = config.chatDuration * 1000;
    streamEntries.slice().forEach(function (entry) {
      if (entry.leaving) return;
      if (entry.createdAt + ttlMs > current) return;
      removeEntry(entry, false);
    });
  }

  function handleHistory(payload) {
    if (!payload || typeof payload !== "object") return;
    if (payload.persist !== true) {
      pendingHistory = null;
      return;
    }
    pendingHistory = payload;
    applyPendingHistory();
  }

  function applyPendingHistory() {
    if (
      !pendingHistory ||
      !els.stack ||
      !config.enabled ||
      !config.persistHistory
    ) {
      return;
    }
    var payload = pendingHistory;
    if (
      payload.provider !== config.provider ||
      String(payload.roomId || "") !== config.roomId ||
      (payload.blivechatUrl &&
        payload.blivechatUrl !== config.blivechatUrl) ||
      (payload.profileId &&
        currentProfileId &&
        payload.profileId !== currentProfileId)
    ) {
      return;
    }
    pendingHistory = null;
    var events = Array.isArray(payload.events) ? payload.events : [];
    replaying = true;
    try {
      events.forEach(function (item) {
        ingest(item, { replay: true });
      });
    } finally {
      replaying = false;
    }
    sortEntriesByTime();
    layoutStack();
    trimChatOverflow();
    cleanup();
  }

  function clearDemoEntries(animated) {
    getAllEntries()
      .filter(function (entry) {
        return entry.isDemo;
      })
      .forEach(function (entry) {
        seenIds.delete(entry.data.id);
        removeEntry(entry, !animated);
      });
  }

  /**
   * 演示结束后逐个退场剩余的演示条目；每条仍按 Toast 规则保留占位，
   * 退场完成后再移除并补位，不会同时清空。
   */
  function retireDemoEntries() {
    var demos = getAllEntries().filter(function (entry) {
      return entry.isDemo && !entry.leaving;
    });

    demos.forEach(function (entry, index) {
      var exitTimer = setTimeout(function () {
        removeEntry(entry, false);
      }, index * DEMO_EXIT_STAGGER_MS);
      demoTimers.push(exitTimer);
    });

    var hideTimer = setTimeout(function () {
      if (!config.enabled && !demoActive) {
        clearAll();
        renderVisibility();
      }
    }, Math.max(0, (demos.length - 1) * DEMO_EXIT_STAGGER_MS) + EXIT_DURATION_MS + 60);
    demoTimers.push(hideTimer);
  }

  function cleanup() {
    if (!els.stack) return;
    var current = now();
    cleanupList(pinnedEntries, current);
    cleanupList(featuredEntries, current);
    cleanupChats(current);

    if (demoActive && current >= demoAutoHideAt) {
      demoActive = false;
      clearDemoTimers();
      // 组件已启用时，演示条目与真实消息一样按自身规则保留或到期；
      // 仅演示模式（组件未启用）才在演示计时消息结束后逐个退场。
      if (!config.enabled) retireDemoEntries();
    }
  }

  /* ---------------- 预览演示 ---------------- */

  function demoEvent(kind, index, overrides) {
    var id = "demo_" + ++demoSeq + "_" + index;
    var base = {
      kind: kind,
      id: id,
      provider: "demo",
      timestamp: now(),
      isDemo: true,
      user: {
        name: "演示观众" + index,
        uid: "demo-" + index,
        type: 0,
        guardLevel: 0,
        medalName: "演示牌",
        medalLevel: 8,
        avatarUrl: "",
      },
      content: { text: "", translation: "" },
    };
    var source = overrides || {};
    Object.keys(source).forEach(function (key) {
      if (key === "user" || key === "content") {
        base[key] = Object.assign({}, base[key], source[key]);
      } else {
        base[key] = source[key];
      }
    });
    return base;
  }

  function startDemo() {
    ensureDom();
    if (!els.root) return;
    clearDemoTimers();
    clearDemoEntries(false);
    demoActive = true;
    var samples = [
      demoEvent("chat", 1, {
        user: { name: "早起的猫", guardLevel: 3, medalLevel: 12, medalName: "夜航船" },
        content: { text: "晚上好，今天的背景看起来很适合挂机听歌。" },
      }),
      demoEvent("chat", 2, {
        user: { name: "路过的观众", medalName: "", medalLevel: 0 },
        content: { text: "这个角落消息流很清晰，不挡画面。" },
      }),
      demoEvent("chat", 3, {
        user: { name: "夜猫子", guardLevel: 0, medalName: "", medalLevel: 0 },
        content: { text: "普通弹幕会按留存时长保留或清理。" },
      }),
      demoEvent("gift", 4, {
        user: { name: "小电视爱好者", guardLevel: 0, medalName: "", medalLevel: 0 },
        gift: { name: "小电视飞船", num: 1, totalCoin: 1245000, totalFreeCoin: 0 },
        content: { text: "赠送 小电视飞船 ×1" },
      }),
      demoEvent("guard", 5, {
        user: { name: "夜航员", guardLevel: 2, medalName: "", medalLevel: 0 },
        guard: { level: 2, name: "提督", months: 1, unit: "月" },
        content: { text: "开通 提督 ×1月" },
      }),
      demoEvent("superchat", 6, {
        user: { name: "醒目留言测试", guardLevel: 1, medalName: "夜航船", medalLevel: 21 },
        price: 30,
        durationSec: DEMO_SUPER_CHAT_DURATION_SEC,
        content: { text: "这是一条置顶的醒目留言，会保留到倒计时结束或被撤回。" },
      }),
    ];
    demoAutoHideAt =
      now() +
      (samples.length - 1) * DEMO_STAGGER_MS +
      Math.max(
        DEMO_SUPER_CHAT_DURATION_SEC * 1000,
        config.guardDuration * 1000,
        config.giftDuration * 1000,
      ) +
      DEMO_HOLD_MS;
    renderVisibility();
    samples.forEach(function (sample, index) {
      if (index === 0) {
        ingest(sample);
        return;
      }
      demoTimers.push(
        setTimeout(function () {
          if (demoActive) ingest(sample);
        }, index * DEMO_STAGGER_MS),
      );
    });
  }

  /* ---------------- 配置入口 ---------------- */

  function setConfig(widgets, meta) {
    ensureDom();
    if (!els.root) return;
    var source = widgets && typeof widgets === "object" ? widgets : {};
    var next = utils.normalizeDanmakuWidget(source.danmaku);
    var previous = config;
    var incomingProfileId =
      meta && typeof meta.profileId === "string" ? meta.profileId : "";
    var profileChanged =
      !!incomingProfileId &&
      !!currentProfileId &&
      incomingProfileId !== currentProfileId;
    var connectionChanged =
      previous.provider !== next.provider ||
      previous.roomId !== next.roomId ||
      previous.blivechatUrl !== next.blivechatUrl ||
      profileChanged;
    if (incomingProfileId) currentProfileId = incomingProfileId;
    var wasEnabled = previous.enabled;
    config = next;

    if (connectionChanged) clearAll();
    applyPlacement();
    applyNameDisplay();
    applyAvatarDisplay();
    if (!config.showGifts) removeEntriesByKind("gift");
    if (!config.showGuards) removeEntriesByKind("guard");
    if (previous.giftDuration !== config.giftDuration) {
      updateDurationForKind("gift", config.giftDuration);
    }
    if (previous.guardDuration !== config.guardDuration) {
      updateDurationForKind("guard", config.guardDuration);
    }

    if (!config.enabled) {
      clearDemoTimers();
      demoActive = false;
      clearDemoEntries(false);
      clearAll();
      renderVisibility();
      return;
    }

    if (!wasEnabled) {
      if (!demoActive) {
        clearDemoTimers();
        clearAll();
      }
    }
    renderVisibility();
    layoutStack();
    trimChatOverflow();
    cleanup();
    applyPendingHistory();
  }

  function handleMessage(rawEvent) {
    if (!els.root) return;
    if (!config.enabled && !demoActive) return;
    ingest(rawEvent);
  }

  function init() {
    // DOM 在首次 setConfig 时创建，确保位于 SceneWidgets 初始化后的 widget-layer 中
    global.addEventListener("pagehide", function () {
      stopCleanupTimer();
      clearDemoTimers();
    });
    global.addEventListener("pageshow", function () {
      if (!els.root || els.root.hidden) return;
      ensureCleanupTimer();
      updateStackMetrics();
      layoutStack();
      trimChatOverflow();
      cleanup();
    });
    global.addEventListener("resize", function () {
      if (!els.root) return;
      updateStackMetrics();
      if (!els.root.hidden) {
        layoutStack();
        trimChatOverflow();
      }
    });
    global.addEventListener("message", function (event) {
      if (event.origin !== global.location.origin) return;
      var data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "obs-danmaku-demo") {
        startDemo();
      }
    });
  }

  var api = {
    init: init,
    setConfig: setConfig,
    handleMessage: handleMessage,
    handleHistory: handleHistory,
    demo: startDemo,
  };

  global.SceneDanmaku = api;
  init();
})(typeof window !== "undefined" ? window : globalThis);
