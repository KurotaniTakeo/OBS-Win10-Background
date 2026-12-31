/**
 * 开发服务器守护进程
 * 监听 src/ 目录变更并重启 server.js --dev。
 * 不依赖 node --watch：Windows 上 node --watch 强杀子进程时容易误判为失败并卡在等待状态，
 * 这里自行管理子进程，确保每次保存后都能可靠重启。
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { createLogger } = require("../utils/logger");

const log = createLogger("dev");
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const SRC_DIR = path.join(ROOT_DIR, "src");
const SERVER_ENTRY = path.join(SRC_DIR, "server.js");
const DEBOUNCE_MS = 150;
const KILL_TIMEOUT_MS = 3000;

const IGNORED_BASENAMES = new Set([".DS_Store", "Thumbs.db"]);
const IGNORED_SUFFIXES = ["~", ".tmp", ".temp", ".swp", ".swo", ".bak"];

const watchers = [];
let child = null;
let restarting = false;
let shuttingDown = false;
let debounceTimer = null;
let killTimer = null;
let pendingFilename = "";

function shouldIgnore(filename) {
  if (!filename) return true;
  const base = path.basename(filename);
  if (base.startsWith(".")) return true;
  if (IGNORED_BASENAMES.has(base)) return true;
  if (base === "runner.js") return true;
  return IGNORED_SUFFIXES.some((suffix) => base.endsWith(suffix));
}

function clearKillTimer() {
  if (killTimer) {
    clearTimeout(killTimer);
    killTimer = null;
  }
}

function killChild() {
  const target = child;
  if (!target) return;
  restarting = true;
  clearKillTimer();
  try {
    target.kill("SIGTERM");
  } catch (error) {
    // 进程可能已经退出，交给 exit 事件处理
  }
  killTimer = setTimeout(() => {
    killTimer = null;
    if (child !== target) return;
    log.warn("开发服务器未能在限定时间内退出，正在强制结束");
    try {
      target.kill("SIGKILL");
    } catch (error) {
      // 忽略强制结束失败
    }
  }, KILL_TIMEOUT_MS);
}

function startServer() {
  if (shuttingDown || child) return;
  restarting = false;

  const proc = spawn(process.execPath, [SERVER_ENTRY, "--dev"], {
    cwd: ROOT_DIR,
    env: process.env,
    stdio: "inherit",
  });
  child = proc;

  proc.on("error", (error) => {
    if (child === proc) child = null;
    clearKillTimer();
    log.error("启动开发服务器失败", error.message);
  });

  proc.on("exit", (code, signal) => {
    if (child !== proc) return;
    child = null;
    clearKillTimer();

    const intentional = restarting;
    restarting = false;
    if (shuttingDown) return;

    if (intentional) {
      startServer();
      return;
    }

    const reason = signal ? `信号 ${signal}` : `退出码 ${code}`;
    log.warn(`开发服务器已退出（${reason}），修改 src/ 后会自动重启`);
  });
}

function triggerRestart() {
  if (shuttingDown) return;
  const filename = pendingFilename || "src";
  pendingFilename = "";

  if (!child) {
    log.info(`检测到变更（${filename}），正在启动开发服务器`);
    startServer();
    return;
  }

  log.info(`检测到变更（${filename}），正在重启开发服务器`);
  killChild();
}

function scheduleRestart(filename) {
  if (shuttingDown || shouldIgnore(filename)) return;
  pendingFilename = filename;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    triggerRestart();
  }, DEBOUNCE_MS);
}

function watchDirectoryRecursive(dir) {
  try {
    const watcher = fs.watch(dir, (eventType, filename) => {
      if (filename) scheduleRestart(filename.toString());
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

function startWatching() {
  if (!fs.existsSync(SRC_DIR)) {
    log.warn("未找到 src 目录，无法监听服务端变更");
    return;
  }

  try {
    const watcher = fs.watch(
      SRC_DIR,
      { recursive: true },
      (eventType, filename) => {
        if (filename) scheduleRestart(filename.toString());
      },
    );
    watcher.on("error", (error) => {
      log.error("监听 src/ 失败:", error.message);
    });
    watchers.push(watcher);
  } catch (error) {
    watchDirectoryRecursive(SRC_DIR);
  }
}

function stopWatching() {
  for (const watcher of watchers) {
    try {
      watcher.close();
    } catch (error) {
      // 忽略关闭错误
    }
  }
  watchers.length = 0;
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  stopWatching();
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  const target = child;
  if (!target || target.exitCode !== null || target.signalCode !== null) {
    process.exit(0);
    return;
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    process.exit(0);
  };
  target.once("exit", finish);
  try {
    target.kill("SIGTERM");
  } catch (error) {
    finish();
    return;
  }
  setTimeout(() => {
    try {
      target.kill("SIGKILL");
    } catch (error) {
      // 忽略强制结束失败
    }
    finish();
  }, KILL_TIMEOUT_MS);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startWatching();
startServer();
