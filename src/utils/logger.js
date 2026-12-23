/**
 * 服务端日志工具
 * 统一输出格式与级别过滤，通过 OBS_LOG_LEVEL 控制最低输出级别
 */

const LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function resolveLevel() {
  const configured = String(process.env.OBS_LOG_LEVEL || "info").toLowerCase();
  return LEVELS[configured] ? configured : "info";
}

const threshold = LEVELS[resolveLevel()];

function formatTime(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function createLogger(scope) {
  const write = (level, args) => {
    if (LEVELS[level] < threshold) return;
    const method = console[level] || console.log;
    const label = level.toUpperCase().padEnd(5);
    method.call(console, `${formatTime(new Date())} ${label} [${scope}]`, ...args);
  };

  return {
    debug: (...args) => write("debug", args),
    info: (...args) => write("info", args),
    warn: (...args) => write("warn", args),
    error: (...args) => write("error", args),
  };
}

module.exports = {
  createLogger,
};
