/**
 * 开发模式热重载模块
 * 监听 public/ 目录变更，通过 SSE 通知浏览器刷新或热替换样式
 * 仅在 --dev 模式下启用，不影响生产模式
 */

const fs = require("fs");
const path = require("path");
const { createLogger } = require("../utils/logger");

const log = createLogger("dev");
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const CLIENT_SCRIPT_PATH = path.join(__dirname, "client.js");
const DEV_SCRIPT_TAG = '<script src="/__dev/reload.js"></script>';
const DEBOUNCE_MS = 100;
const HEARTBEAT_MS = 15000;

const IGNORED_BASENAMES = new Set([".DS_Store", "Thumbs.db"]);
const IGNORED_SUFFIXES = ["~", ".tmp", ".temp", ".swp", ".swo", ".bak"];

let started = false;
const clients = new Set();
const watchers = [];
const pendingCss = new Set();
let pendingReload = false;
let flushTimer = null;

/**
 * 判断文件是否为需要忽略的临时文件
 * @param {string} filename
 * @returns {boolean}
 */
function shouldIgnore(filename) {
  if (!filename) {
    return true;
  }
  const base = path.basename(filename);
  if (base.startsWith(".")) {
    return true;
  }
  if (IGNORED_BASENAMES.has(base)) {
    return true;
  }
  return IGNORED_SUFFIXES.some((suffix) => base.endsWith(suffix));
}

/**
 * 向所有 SSE 客户端广播事件
 * @param {string} event
 * @param {Object} data
 */
function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data || {})}\n\n`;
  for (const client of clients) {
    try {
      client.write(payload);
    } catch (error) {
      clients.delete(client);
    }
  }
}

/**
 * 合并短时间内的多次文件变更后统一广播
 */
function flushPendingChanges() {
  flushTimer = null;

  if (pendingCss.size > 0) {
    for (const cssPath of pendingCss) {
      broadcast("css", { path: cssPath });
    }
    pendingCss.clear();
  }

  if (pendingReload) {
    pendingReload = false;
    broadcast("reload", {});
  }
}

/**
 * 处理单个文件变更事件
 * @param {string} filename - 相对 public/ 的文件路径
 */
function handleFileChange(filename) {
  if (!filename || shouldIgnore(filename)) {
    return;
  }

  const normalized = filename.split(path.sep).join("/");
  const publicPath = "/" + normalized.replace(/^\/+/, "");

  if (path.extname(normalized).toLowerCase() === ".css") {
    pendingCss.add(publicPath);
  } else {
    pendingReload = true;
  }

  if (flushTimer === null) {
    flushTimer = setTimeout(flushPendingChanges, DEBOUNCE_MS);
  }
}

/**
 * 递归监听目录（用于不支持 recursive 的平台兜底）
 * @param {string} dir
 */
function watchDirectoryRecursive(dir) {
  try {
    const watcher = fs.watch(dir, (eventType, filename) => {
      if (!filename) {
        return;
      }
      handleFileChange(filename.toString());
    });
    watcher.on("error", (error) => {
      log.error(`监听目录失败: ${dir}`, error.message);
    });
    watchers.push(watcher);
  } catch (error) {
    log.warn(`无法监听目录: ${dir}`, error.message);
  }

  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    return;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      watchDirectoryRecursive(path.join(dir, entry.name));
    }
  }
}

/**
 * 开始监听 public/ 目录
 */
function start() {
  if (started) {
    return;
  }
  started = true;

  if (!fs.existsSync(PUBLIC_DIR)) {
    log.warn("未找到 public 目录，开发热重载未启动");
    return;
  }

  try {
    const watcher = fs.watch(
      PUBLIC_DIR,
      { recursive: true },
      (eventType, filename) => {
        if (!filename) {
          return;
        }
        handleFileChange(filename.toString());
      },
    );
    watcher.on("error", (error) => {
      log.error("文件监听出错:", error.message);
    });
    watchers.push(watcher);
  } catch (error) {
    // 部分平台不支持 recursive，退回到逐目录监听
    watchDirectoryRecursive(PUBLIC_DIR);
  }
}

/**
 * 停止所有监听（用于优雅退出）
 */
function stop() {
  for (const watcher of watchers) {
    try {
      watcher.close();
    } catch (error) {
      // 忽略关闭错误
    }
  }
  watchers.length = 0;

  for (const client of clients) {
    try {
      client.end();
    } catch (error) {
      // 忽略关闭错误
    }
  }
  clients.clear();

  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  pendingCss.clear();
  pendingReload = false;
  started = false;
}

/**
 * 处理 SSE 连接请求
 * @param {Object} req
 * @param {Object} res
 */
function handleReloadRequest(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(": connected\n\n");
  clients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch (error) {
      clearInterval(heartbeat);
      clients.delete(res);
    }
  }, HEARTBEAT_MS);

  const cleanup = () => {
    clearInterval(heartbeat);
    clients.delete(res);
  };

  req.on("close", cleanup);
  req.on("error", cleanup);
}

/**
 * 下发浏览器端热重载脚本
 * @param {Object} req
 * @param {Object} res
 */
function serveClientScript(req, res) {
  try {
    const content = fs.readFileSync(CLIENT_SCRIPT_PATH);
    res.writeHead(200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(content);
  } catch (error) {
    log.error("读取热重载客户端脚本失败", error);
    res.writeHead(500);
    res.end("Internal Server Error");
  }
}

/**
 * 在 HTML 中注入热重载脚本
 * @param {string} html
 * @returns {string}
 */
function injectDevScript(html) {
  if (typeof html !== "string" || html.includes(DEV_SCRIPT_TAG)) {
    return html;
  }

  const index = html.toLowerCase().lastIndexOf("</body>");
  if (index === -1) {
    return `${html}\n${DEV_SCRIPT_TAG}`;
  }

  return `${html.slice(0, index)}${DEV_SCRIPT_TAG}\n${html.slice(index)}`;
}

module.exports = {
  start,
  stop,
  handleReloadRequest,
  serveClientScript,
  injectDevScript,
};
