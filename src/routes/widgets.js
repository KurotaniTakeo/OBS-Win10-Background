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

function createWidgetRoutes(providerManager) {
  providerManager.setHandlers({
    onNowPlaying: (state) => widgetEvents.broadcastNowPlaying(state),
    onDanmaku: (message) => widgetEvents.broadcastDanmaku(message),
    onDanmakuStatus: (status) => widgetEvents.broadcastDanmakuStatus(status),
  });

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

  function handleWidgetEvents(req, res) {
    providerManager.startNowPlaying();
    widgetEvents.subscribe(req, res, [
      { event: "now-playing", data: providerManager.nowPlaying.getState() },
      { event: "danmaku-status", data: providerManager.getDanmakuStatus() },
    ]);
  }

  return {
    handleNowPlayingState,
    handleNowPlayingStatus,
    handleNowPlayingRecheck,
    handleNowPlayingArtwork,
    handleDanmakuStatus,
    handleDanmakuRecheck,
    handleWidgetEvents,
  };
}

module.exports = { createWidgetRoutes };
