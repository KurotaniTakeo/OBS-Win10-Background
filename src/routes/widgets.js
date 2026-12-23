/**
 * 小组件 API 路由
 * Now Playing 状态、封面缓存与 SSE 实时事件。
 */

const widgetEvents = require("../widgets/events");

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function createWidgetRoutes(nowPlayingService) {
  nowPlayingService.onChange = (state) => {
    widgetEvents.broadcastNowPlaying(state);
  };

  function handleNowPlayingState(req, res) {
    nowPlayingService.start();
    sendJson(res, 200, nowPlayingService.getState());
  }

  function handleNowPlayingStatus(req, res) {
    sendJson(res, 200, nowPlayingService.getStatus());
  }

  function handleNowPlayingRecheck(req, res) {
    sendJson(res, 200, nowPlayingService.recheck());
  }

  function handleNowPlayingArtwork(req, res, artworkId) {
    const artwork = nowPlayingService.getArtwork(artworkId);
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

  function handleWidgetEvents(req, res) {
    nowPlayingService.start();
    widgetEvents.subscribe(req, res, [
      { event: "now-playing", data: nowPlayingService.getState() },
    ]);
  }

  return {
    handleNowPlayingState,
    handleNowPlayingStatus,
    handleNowPlayingRecheck,
    handleNowPlayingArtwork,
    handleWidgetEvents,
  };
}

module.exports = { createWidgetRoutes };
