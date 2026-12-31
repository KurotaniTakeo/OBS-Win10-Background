/**
 * 全局设置（配置页自身的行为与外观）
 * 与场景配置分开保存，切换配置方案不会改变这些设置。
 */

const fs = require("fs");
const path = require("path");
const { createLogger } = require("../utils/logger");

const log = createLogger("preferences");
const ROOT_DIR = path.dirname(path.dirname(__dirname));
const CONFIG_DIR = path.join(ROOT_DIR, "configs");
const PREFERENCES_FILE = path.join(CONFIG_DIR, "preferences.json");
const PREFERENCES_BACKUP_FILE = path.join(CONFIG_DIR, "preferences.json.bak");

const DEFAULT_PREFERENCES = Object.freeze({
  version: 1,
  followThemeColor: true,
  autoSave: true,
  autoSaveDelayMs: 250,
  sceneApplyDelayMs: 250,
  sidebarHoverExpand: true,
  language: "zh-CN",
  port: 18080,
  uiFont: "default",
  uiFontCustom: "",
  uiFontFallback:
    "Microsoft YaHei UI, PingFang SC, Noto Sans CJK SC, sans-serif",
  iconLibrary: "auto",
  performanceMode: false,
  toastPosition: "bottom-right",
});

const BOOLEAN_KEYS = [
  "followThemeColor",
  "autoSave",
  "sidebarHoverExpand",
  "performanceMode",
];
const UI_FONTS = new Set(["default", "yahei", "system", "custom"]);
const ICON_LIBRARIES = new Set(["auto", "segoe", "fluent"]);
const LANGUAGES = new Set(["zh-CN"]);
const TOAST_POSITIONS = new Set(["bottom-right", "top-right"]);
const MIN_AUTO_SAVE_DELAY_MS = 250;
const MAX_AUTO_SAVE_DELAY_MS = 10000;
const MIN_SCENE_APPLY_DELAY_MS = 0;
const MAX_SCENE_APPLY_DELAY_MS = 10000;
const MIN_PORT = 1024;
const MAX_PORT = 65535;
const ALLOWED_KEYS = new Set([
  ...BOOLEAN_KEYS,
  "autoSaveDelayMs",
  "sceneApplyDelayMs",
  "language",
  "port",
  "uiFont",
  "uiFontCustom",
  "uiFontFallback",
  "iconLibrary",
  "toastPosition",
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function createValidationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

/**
 * 校验并归一化一个设置值，非法值直接拒绝，避免部分写入。
 * @param {string} key
 * @param {*} value
 */
function validatePreferenceValue(key, value) {
  if (BOOLEAN_KEYS.includes(key)) {
    if (typeof value !== "boolean") {
      throw createValidationError(`设置项 ${key} 必须是开关值`);
    }
    return value;
  }

  if (key === "autoSaveDelayMs") {
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < MIN_AUTO_SAVE_DELAY_MS ||
      value > MAX_AUTO_SAVE_DELAY_MS
    ) {
      throw createValidationError("自动保存计时器必须在 0.25 到 10 秒之间");
    }
    return value;
  }

  if (key === "sceneApplyDelayMs") {
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < MIN_SCENE_APPLY_DELAY_MS ||
      value > MAX_SCENE_APPLY_DELAY_MS
    ) {
      throw createValidationError("OBS 应用延迟必须在 0 到 10 秒之间");
    }
    return value;
  }

  if (key === "language") {
    if (typeof value !== "string" || !LANGUAGES.has(value)) {
      throw createValidationError("当前仅支持简体中文");
    }
    return value;
  }

  if (key === "port") {
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < MIN_PORT ||
      value > MAX_PORT
    ) {
      throw createValidationError("端口号必须是 1024 到 65535 之间的整数");
    }
    return value;
  }

  if (key === "uiFont") {
    if (typeof value !== "string" || !UI_FONTS.has(value)) {
      throw createValidationError("不支持的界面字体");
    }
    return value;
  }

  if (key === "iconLibrary") {
    if (typeof value !== "string" || !ICON_LIBRARIES.has(value)) {
      throw createValidationError("不支持的图标库");
    }
    return value;
  }

  if (key === "toastPosition") {
    if (typeof value !== "string" || !TOAST_POSITIONS.has(value)) {
      throw createValidationError("Toast 通知位置仅支持右下角或右上角");
    }
    return value;
  }

  if (key === "uiFontCustom" || key === "uiFontFallback") {
    const maxLength = key === "uiFontCustom" ? 120 : 300;
    if (typeof value !== "string") {
      throw createValidationError("字体设置必须是文本");
    }
    if (value.length > maxLength) {
      throw createValidationError(`字体设置不能超过 ${maxLength} 个字符`);
    }
    if (/[\u0000-\u001f\u007f{};]/.test(value)) {
      throw createValidationError("字体设置包含不支持的字符");
    }
    return value.trim();
  }

  throw createValidationError(`未知的设置项: ${key}`);
}

function sanitizeStoredPreferences(data) {
  const result = { ...DEFAULT_PREFERENCES };
  if (!isPlainObject(data)) return result;

  for (const key of ALLOWED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
    try {
      result[key] = validatePreferenceValue(key, data[key]);
    } catch (error) {
      log.warn(`忽略无效设置 ${key}，使用默认值`);
    }
  }
  return result;
}

function readPreferencesFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const data = JSON.parse(raw);
  if (!isPlainObject(data)) {
    throw new Error("全局设置文件格式不正确");
  }
  return sanitizeStoredPreferences(data);
}

/**
 * 读取全局设置；文件损坏时尝试备份，再退回默认值。
 */
function getPreferences() {
  ensureDirectory();
  if (!fs.existsSync(PREFERENCES_FILE)) {
    return { ...DEFAULT_PREFERENCES };
  }

  try {
    return readPreferencesFile(PREFERENCES_FILE);
  } catch (error) {
    log.warn("读取全局设置失败，尝试恢复备份:", error.message);
  }

  if (fs.existsSync(PREFERENCES_BACKUP_FILE)) {
    try {
      const recovered = readPreferencesFile(PREFERENCES_BACKUP_FILE);
      try {
        fs.copyFileSync(PREFERENCES_BACKUP_FILE, PREFERENCES_FILE);
      } catch (restoreError) {
        log.warn("写回恢复后的全局设置失败:", restoreError.message);
      }
      log.info("已从备份恢复全局设置");
      return recovered;
    } catch (error) {
      log.warn("全局设置备份也不可用，使用默认值:", error.message);
    }
  }

  return { ...DEFAULT_PREFERENCES };
}

function ensureDirectory() {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
}

function writePreferencesFile(data) {
  ensureDirectory();
  const temporaryFile = `${PREFERENCES_FILE}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(data, null, 2), "utf8");
  if (fs.existsSync(PREFERENCES_FILE)) {
    try {
      fs.copyFileSync(PREFERENCES_FILE, PREFERENCES_BACKUP_FILE);
    } catch (error) {
      log.warn("备份全局设置失败:", error.message);
    }
  }
  fs.renameSync(temporaryFile, PREFERENCES_FILE);
}

/**
 * 合并并保存全局设置改动。
 * @param {Object} updates 仅包含需要修改的字段
 */
function updatePreferences(updates) {
  if (!isPlainObject(updates)) {
    throw createValidationError("设置内容格式不正确");
  }

  const normalizedUpdates = {};
  for (const key of Object.keys(updates)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw createValidationError(`未知的设置项: ${key}`);
    }
    normalizedUpdates[key] = validatePreferenceValue(key, updates[key]);
  }

  const next = { ...getPreferences(), ...normalizedUpdates };
  writePreferencesFile(next);
  return next;
}

/**
 * 用户偏好的首选端口；PORT 环境变量由 server.js 自行优先处理。
 */
function getPreferredPort() {
  return getPreferences().port;
}

module.exports = {
  DEFAULT_PREFERENCES,
  MIN_AUTO_SAVE_DELAY_MS,
  MAX_AUTO_SAVE_DELAY_MS,
  MIN_PORT,
  MAX_PORT,
  getPreferences,
  updatePreferences,
  getPreferredPort,
  validatePreferenceValue,
  PREFERENCES_FILE,
};
