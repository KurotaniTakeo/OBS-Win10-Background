/**
 * 小组件 API 路由
 * Now Playing 状态、封面缓存、弹幕数据源状态与 SSE 实时事件。
 */

const widgetEvents = require("../widgets/events");

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function createWidgetRoutes(providerManager, danmakuHistory, oopzVoice) {
  providerManager.setHandlers({
    onNowPlaying: (state) => widgetEvents.broadcastNowPlaying(state),
    onDanmaku: (message) => {
      if (danmakuHistory) danmakuHistory.record(message);
      widgetEvents.broadcastDanmaku(message);
    },
    onDanmakuStatus: (status) => widgetEvents.broadcastDanmakuStatus(status),
  });

  if (oopzVoice) {
    oopzVoice.onChange = (state) => widgetEvents.broadcastOopzState(state);
    oopzVoice.onToast = (payload) => widgetEvents.broadcastOopzToast(payload);
  }

  function handleNowPlayingState(req, res) {
    providerManager.startNowPlaying();
    sendJson(res, 200, providerManager.nowPlaying.getState());
  }

  function handleNowPlayingStatus(req, res) {
    sendJson(res, 200, providerManager.nowPlaying.getStatus());
  }

  function handleNowPlayingRecheck(req, res) {
    sendJson(res, 200, providerManager.nowPlaying.recheck());
  }

  function handleNowPlayingArtwork(req, res, artworkId) {
    const artwork = providerManager.nowPlaying.getArtwork(artworkId);
    if (!artwork) {
      sendJson(res, 404, { success: false, message: "封面不存在" });
      return;
    }
    res.writeHead(200, {
      "Content-Type": artwork.mime,
      "Content-Length": artwork.buffer.length,
      "Cache-Control": "public, max-age=86400, immutable",
    });
    res.end(artwork.buffer);
  }

  function handleDanmakuStatus(req, res) {
    sendJson(res, 200, providerManager.getDanmakuStatus());
  }

  function handleDanmakuRecheck(req, res) {
    sendJson(res, 200, providerManager.recheckDanmaku());
  }

  function handleDanmakuHistoryClear(req, res) {
    if (!danmakuHistory) {
      sendJson(res, 503, { success: false, message: "弹幕历史存储不可用" });
      return;
    }
    const cleared = danmakuHistory.clearActive();
    widgetEvents.broadcastDanmakuHistory(danmakuHistory.getSnapshot());
    sendJson(res, 200, { success: true, cleared: cleared });
  }

  function getOopzFallbackState() {
    const supported = process.platform === "win32";
    return {
      source: "oopz-local",
      platform: process.platform,
      supported: supported,
      state: supported ? "stopped" : "unsupported",
      connected: false,
      voice: false,
      members: [],
      updatedAt: Date.now(),
      lastError: "",
    };
  }

  function handleOopzState(req, res) {
    if (oopzVoice) oopzVoice.start();
    sendJson(
      res,
      200,
      oopzVoice ? oopzVoice.getState() : getOopzFallbackState(),
    );
  }

  function handleOopzRecheck(req, res) {
    if (!oopzVoice) {
      sendJson(res, 200, getOopzFallbackState());
      return;
    }
    sendJson(res, 200, oopzVoice.recheck());
  }

  function handleOopzAvatar(req, res, avatarId) {
    const avatar = oopzVoice ? oopzVoice.getAvatar(avatarId) : null;
    if (!avatar) {
      sendJson(res, 404, { success: false, message: "头像不存在" });
      return;
    }
    res.writeHead(200, {
      "Content-Type": avatar.mime,
      "Content-Length": avatar.buffer.length,
      "Cache-Control": "public, max-age=86400, immutable",
    });
    res.end(avatar.buffer);
  }

  function handleWidgetEvents(req, res) {
    providerManager.startNowPlaying();
    const initialEvents = [
      { event: "now-playing", data: providerManager.nowPlaying.getState() },
      { event: "danmaku-status", data: providerManager.getDanmakuStatus() },
      {
        event: "oopz-state",
        data: oopzVoice ? oopzVoice.getState() : getOopzFallbackState(),
      },
    ];
    if (danmakuHistory) {
      initialEvents.push({
        event: "danmaku-history",
        data: danmakuHistory.getSnapshot(),
      });
    }
    widgetEvents.subscribe(req, res, initialEvents);
  }

  return {
    handleNowPlayingState,
    handleNowPlayingStatus,
    handleNowPlayingRecheck,
    handleNowPlayingArtwork,
    handleDanmakuStatus,
    handleDanmakuRecheck,
    handleDanmakuHistoryClear,
    handleOopzState,
    handleOopzRecheck,
    handleOopzAvatar,
    handleWidgetEvents,
  };
}

module.exports = { createWidgetRoutes };
