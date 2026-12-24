/**
 * 小组件实时事件中心（Server-Sent Events）
 * 负责将 Now Playing 状态与配置变更推送到场景页 / 预览页。
 */

const clients = new Set();

function writeEvent(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch (error) {
    // 连接已断开，由 close 事件清理
  }
}

function broadcast(event, data) {
  clients.forEach((client) => {
    writeEvent(client.res, event, data);
  });
}

function subscribe(req, res, initialEvents) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }

  const client = { res, timer: null };
  clients.add(client);

  (initialEvents || []).forEach((item) => {
    writeEvent(res, item.event, item.data);
  });

  client.timer = setInterval(() => {
    try {
      res.write(": keep-alive\n\n");
    } catch (error) {
      cleanup();
    }
  }, 20000);
  if (typeof client.timer.unref === "function") {
    client.timer.unref();
  }

  const cleanup = () => {
    if (!clients.has(client)) return;
    clients.delete(client);
    if (client.timer) clearInterval(client.timer);
  };

  req.on("close", cleanup);
  req.on("aborted", cleanup);
  res.on("error", cleanup);
}

function broadcastNowPlaying(state) {
  broadcast("now-playing", state);
}

function broadcastDanmaku(message) {
  if (!message) return;
  broadcast("danmaku-message", message);
}

function broadcastDanmakuStatus(status) {
  if (!status) return;
  broadcast("danmaku-status", status);
}

function broadcastDanmakuHistory(payload) {
  if (!payload) return;
  broadcast("danmaku-history", payload);
}

function broadcastOopzState(state) {
  if (!state) return;
  broadcast("oopz-state", state);
}

function broadcastOopzToast(payload) {
  if (!payload) return;
  broadcast("oopz-toast", payload);
}

function broadcastConfigUpdated(payload) {
  broadcast("config-updated", payload || {});
}

module.exports = {
  subscribe,
  broadcastNowPlaying,
  broadcastDanmaku,
  broadcastDanmakuStatus,
  broadcastDanmakuHistory,
  broadcastOopzState,
  broadcastOopzToast,
  broadcastConfigUpdated,
};
