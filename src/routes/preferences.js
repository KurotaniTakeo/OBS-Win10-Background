/**
 * 全局设置 API
 * GET   /api/preferences  读取配置页设置与当前服务端口
 * PATCH /api/preferences  保存部分设置
 */

const { getPreferences, updatePreferences } = require("../config/preferences");
const { createLogger } = require("../utils/logger");

const log = createLogger("preferences-api");
const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let totalBytes = 0;
    let finished = false;

    const fail = (error) => {
      if (finished) return;
      finished = true;
      reject(error);
    };

    req.on("data", (chunk) => {
      if (finished) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const error = new Error("请求体过大");
        error.statusCode = 413;
        fail(error);
        req.resume();
        return;
      }
      body += chunk.toString();
    });

    req.on("end", () => {
      if (finished) return;
      finished = true;
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        const parseError = new Error("请求体格式错误");
        parseError.statusCode = 400;
        reject(parseError);
      }
    });

    req.on("error", fail);
    req.on("aborted", () => fail(new Error("请求已中断")));
  });
}

function createPreferencesHandlers({ getServerState }) {
  const buildServerState = () => {
    const state = getServerState() || {};
    return {
      port: state.port,
      portManagedByEnv: Boolean(state.portManagedByEnv),
    };
  };

  function handleGetPreferences(req, res) {
    sendJson(res, 200, {
      preferences: getPreferences(),
      server: buildServerState(),
    });
  }

  async function handleUpdatePreferences(req, res) {
    try {
      const body = await readJsonBody(req);
      const updates =
        body && typeof body === "object" && body.preferences
          ? body.preferences
          : body;
      const preferences = updatePreferences(updates);
      sendJson(res, 200, {
        success: true,
        preferences,
        server: buildServerState(),
      });
    } catch (error) {
      const statusCode = error.statusCode || 500;
      if (statusCode >= 500) {
        log.error("保存全局设置失败", error);
      }
      sendJson(res, statusCode, {
        success: false,
        message: error.message || "保存全局设置失败",
      });
    }
  }

  return { handleGetPreferences, handleUpdatePreferences };
}

module.exports = {
  createPreferencesHandlers,
  readJsonBody,
};
