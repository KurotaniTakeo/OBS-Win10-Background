/**
 * 配置管理模块
 * 提供配置文件的读写、迁移和默认配置管理
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const WidgetUtils = require("../../public/js/utils/widget-utils");
const { createLogger } = require("../utils/logger");

const log = createLogger("config");
const ROOT_DIR = path.dirname(path.dirname(__dirname));
const CONFIG_DIR = path.join(ROOT_DIR, "configs");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");
const CONFIG_BACKUP_FILE = path.join(CONFIG_DIR, "config.json.bak");
const DEFAULT_CONFIG_FILE = path.join(CONFIG_DIR, "config.default.json");

function hasOwn(object, key) {
  return (
    object !== null &&
    typeof object === "object" &&
    Object.prototype.hasOwnProperty.call(object, key)
  );
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function generateProfileId() {
  return `profile_${crypto.randomUUID()}`;
}

function validateProfileName(name, data, excludeId = null) {
  if (typeof name !== "string") {
    throw new Error("配置名称必须是文本");
  }
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("配置名称不能为空");
  }
  if (trimmed.length > 80) {
    throw new Error("配置名称不能超过 80 个字符");
  }
  if (data && data.profiles) {
    const lower = trimmed.toLowerCase();
    for (const id of Object.keys(data.profiles)) {
      if (id === excludeId) continue;
      const existing = data.profiles[id];
      if (
        existing &&
        typeof existing.name === "string" &&
        existing.name.trim().toLowerCase() === lower
      ) {
        throw new Error("已存在同名配置");
      }
    }
  }
  return trimmed;
}

function readConfigFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const data = JSON.parse(raw);
  if (!isPlainObject(data)) {
    throw new Error("配置文件内容格式不正确");
  }
  return data;
}

// 旧位置的配置文件路径（用于迁移）
const LEGACY_ROOT_CONFIG_FILE = path.join(ROOT_DIR, "config.json");
const LEGACY_ROOT_DEFAULT_CONFIG_FILE = path.join(
  ROOT_DIR,
  "config.default.json",
);
const LEGACY_CONFIG_DIR = path.join(path.dirname(__dirname), "config");
const LEGACY_CONFIG_FILE = path.join(LEGACY_CONFIG_DIR, "config.json");
const LEGACY_DEFAULT_CONFIG_FILE = path.join(
  LEGACY_CONFIG_DIR,
  "config.default.json",
);

/**
 * 确保配置目录存在，并迁移旧配置文件
 */
function ensureConfigDir() {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }

  // 迁移根目录的 config.json
  if (fs.existsSync(LEGACY_ROOT_CONFIG_FILE) && !fs.existsSync(CONFIG_FILE)) {
    try {
      fs.renameSync(LEGACY_ROOT_CONFIG_FILE, CONFIG_FILE);
      log.info("已迁移根目录 config.json 到 configs 目录");
    } catch (error) {
      fs.copyFileSync(LEGACY_ROOT_CONFIG_FILE, CONFIG_FILE);
      log.info("已复制根目录 config.json 到 configs 目录");
    }
  }

  // 迁移根目录的 config.default.json
  if (
    fs.existsSync(LEGACY_ROOT_DEFAULT_CONFIG_FILE) &&
    !fs.existsSync(DEFAULT_CONFIG_FILE)
  ) {
    try {
      fs.renameSync(LEGACY_ROOT_DEFAULT_CONFIG_FILE, DEFAULT_CONFIG_FILE);
      log.info("已迁移根目录 config.default.json 到 configs 目录");
    } catch (error) {
      fs.copyFileSync(LEGACY_ROOT_DEFAULT_CONFIG_FILE, DEFAULT_CONFIG_FILE);
      log.info("已复制根目录 config.default.json 到 configs 目录");
    }
  }

  // 迁移旧位置的 config.json
  if (fs.existsSync(LEGACY_CONFIG_FILE) && !fs.existsSync(CONFIG_FILE)) {
    try {
      fs.renameSync(LEGACY_CONFIG_FILE, CONFIG_FILE);
      log.info("已迁移旧位置 config.json 到 configs 目录");
    } catch (error) {
      fs.copyFileSync(LEGACY_CONFIG_FILE, CONFIG_FILE);
      log.info("已复制旧位置 config.json 到 configs 目录");
    }
  }

  // 迁移旧位置的 config.default.json
  if (
    fs.existsSync(LEGACY_DEFAULT_CONFIG_FILE) &&
    !fs.existsSync(DEFAULT_CONFIG_FILE)
  ) {
    try {
      fs.renameSync(LEGACY_DEFAULT_CONFIG_FILE, DEFAULT_CONFIG_FILE);
      log.info("已迁移旧位置 config.default.json 到 configs 目录");
    } catch (error) {
      fs.copyFileSync(LEGACY_DEFAULT_CONFIG_FILE, DEFAULT_CONFIG_FILE);
      log.info("已复制旧位置 config.default.json 到 configs 目录");
    }
  }
}

/**
 * 读取默认配置
 * @returns {Object} 默认配置对象
 */
function readDefaultConfig() {
  ensureConfigDir();

  if (fs.existsSync(DEFAULT_CONFIG_FILE)) {
    const raw = fs.readFileSync(DEFAULT_CONFIG_FILE, "utf8");
    return JSON.parse(raw);
  }

  // 如果默认配置文件不存在，返回硬编码的默认配置
  return {
    isFirstLaunch: true,
    fontFamily:
      "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    fontSize: 18,
    themeColor: "#006eca",
    sidebarBgColor: "#1a1a1a",
    showSidebarGlow: true,
    showTitleBar: true,
    showFooterBar: false,
    showLogoIcon: true,
    showNavIcons: true,
    showBottomIcon: true,
    enableTitleBarFont: true,
    logoIcon: "",
    navIconsBlack: "&#xE7FC;,&#xE790;,&#xF1AD;",
    navActiveIndex: 0,
    bottomIcon: "",
    windowTitle: "OBS Windows 10 Background",
    windowTitleFont:
      "Segoe UI, 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
    windowTitleFontSize: 20,
    titleBarMaximized: false,
    titleBarButtons: "&#xE921;,&#xE923;,&#xE8BB;",
    titleBarButtonVisibility: {
      minimize: true,
      maximize: true,
      close: true,
    },
  };
}

function buildDefaultGlobalWidgets() {
  const defaultConfig = readDefaultConfig();
  return WidgetUtils.normalizeGlobalWidgets(defaultConfig.widgets);
}

function attachGlobalWidgets(data, config) {
  const globalWidgets = WidgetUtils.normalizeGlobalWidgets(
    data && data.globalWidgets,
  );
  const result = { ...config, globalWidgets };
  return result;
}

/**
 * 读取用户配置
 * @returns {Object} 用户配置对象（包含currentProfile和profiles）
 */
function readConfig() {
  ensureConfigDir();

  if (fs.existsSync(CONFIG_FILE)) {
    let data;
    try {
      data = readConfigFile(CONFIG_FILE);
    } catch (error) {
      log.error("配置文件解析失败:", error.message);
      if (fs.existsSync(CONFIG_BACKUP_FILE)) {
        try {
          data = readConfigFile(CONFIG_BACKUP_FILE);
          fs.copyFileSync(CONFIG_BACKUP_FILE, CONFIG_FILE);
          log.warn("已从 config.json.bak 恢复配置");
        } catch (backupError) {
          log.error("备份配置文件也无法恢复:", backupError.message);
          throw new Error(
            "配置文件损坏，且备份文件不可用。请检查 configs/config.json 或 configs/config.json.bak",
          );
        }
      } else {
        throw new Error(
          "配置文件损坏，无法解析。请检查 configs/config.json",
        );
      }
    }

    // 检查是否为旧格式配置文件（直接包含配置项）
    if (!data.profiles && !data.currentProfile) {
      log.info("检测到旧格式配置文件，正在迁移...");
      // 将旧配置迁移为新格式
      const oldConfig = { ...data };
      delete oldConfig._comment;

      // 提取全局配置项
      const { isFirstLaunch, ...profileConfig } = oldConfig;

      const newData = {
        isFirstLaunch: isFirstLaunch !== undefined ? isFirstLaunch : true,
        currentProfile: "default",
        profiles: {
          default: {
            name: "默认配置",
            isDefault: true,
            config: profileConfig,
          },
        },
        globalWidgets: buildDefaultGlobalWidgets(),
        _comment: "配置文件支持多个配置切换。默认配置不可删除和修改名称。",
      };
      saveConfig(newData);
      return newData;
    }

    // 确保存在全局 isFirstLaunch
    if (data.isFirstLaunch === undefined) {
      data.isFirstLaunch = true;
    }

    // 兼容旧配置：补齐顶层全局小组件设置
    if (!isPlainObject(data.globalWidgets)) {
      data.globalWidgets = buildDefaultGlobalWidgets();
    }

    return data;
  }

  // 如果配置文件不存在，返回默认配置
  const defaultConfigData = readDefaultConfig();
  const newData = {
    currentProfile: "default",
    profiles: {
      default: {
        name: "默认配置",
        isDefault: true,
        config: defaultConfigData,
      },
    },
    globalWidgets: buildDefaultGlobalWidgets(),
    _comment: "配置文件支持多个配置切换。默认配置不可删除和修改名称。",
  };
  return newData;
}

/**
 * 保存配置
 * @param {Object} config - 要保存的配置对象（包含currentProfile和profiles）
 */
function saveConfig(config) {
  ensureConfigDir();

  // 保留最近一次可解析的配置作为备份，避免损坏后无法恢复
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const previous = fs.readFileSync(CONFIG_FILE, "utf8");
      JSON.parse(previous);
      fs.writeFileSync(CONFIG_BACKUP_FILE, previous, "utf8");
    } catch (error) {
      // 当前文件已损坏时不覆盖已有备份
    }
  }

  const tempFile = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(config, null, 4), "utf8");
  try {
    fs.renameSync(tempFile, CONFIG_FILE);
  } catch (error) {
    // 某些 Windows 环境（如杀毒软件占用）下重命名覆盖可能失败，降级为直接覆盖
    if (fs.existsSync(CONFIG_FILE)) {
      fs.copyFileSync(tempFile, CONFIG_FILE);
      fs.unlinkSync(tempFile);
    } else {
      try {
        fs.unlinkSync(tempFile);
      } catch (cleanupError) {
        // ignore cleanup error
      }
      throw error;
    }
  }
}

/**
 * 获取当前激活的配置
 * @returns {Object} 当前配置对象（包含全局 isFirstLaunch）
 */
function getCurrentProfileId() {
  const data = readConfig();
  const currentProfile = data.currentProfile || "default";
  if (data.profiles && hasOwn(data.profiles, currentProfile)) {
    return currentProfile;
  }
  if (data.profiles && hasOwn(data.profiles, "default")) {
    return "default";
  }
  return currentProfile;
}

function getCurrentConfig() {
  const data = readConfig();
  const currentProfile = data.currentProfile || "default";

  let config;
  if (data.profiles && hasOwn(data.profiles, currentProfile)) {
    config = { ...data.profiles[currentProfile].config };
  } else if (data.profiles && hasOwn(data.profiles, "default")) {
    // 如果找不到当前配置，返回默认配置
    config = { ...data.profiles.default.config };
  } else {
    config = readDefaultConfig();
  }

  // 添加全局 isFirstLaunch
  config.isFirstLaunch =
    data.isFirstLaunch !== undefined ? data.isFirstLaunch : true;

  return attachGlobalWidgets(data, config);
}

/**
 * 获取当前档案解析后的生效配置（小组件已按 useGlobal 合并全局设置）
 * @returns {Object}
 */
function getEffectiveConfig() {
  const config = getCurrentConfig();
  const globalWidgets = config.globalWidgets;
  config.widgets = WidgetUtils.resolveWidgets(config.widgets, globalWidgets);
  delete config.globalWidgets;
  return config;
}

/**
 * 保存当前激活配置的更改
 * @param {Object} newConfig - 新的配置对象
 * @param {Object} [globalWidgets] - 顶层全局小组件设置
 */
function saveProfileConfig(profileId, newConfig, globalWidgets) {
  if (typeof profileId !== "string" || !profileId) {
    throw new Error("缺少配置 ID");
  }
  if (!isPlainObject(newConfig)) {
    throw new Error("配置内容格式不正确");
  }

  const data = readConfig();
  if (!data.profiles || !hasOwn(data.profiles, profileId)) {
    throw new Error(`配置 "${profileId}" 不存在`);
  }

  // 提取全局配置项，避免写入单个档案的 config
  const {
    isFirstLaunch,
    globalWidgets: embeddedGlobalWidgets,
    ...profileConfig
  } = newConfig;
  const incomingGlobalWidgets =
    globalWidgets !== undefined ? globalWidgets : embeddedGlobalWidgets;

  // 保存全局配置
  if (isFirstLaunch !== undefined) {
    data.isFirstLaunch = isFirstLaunch;
  }
  if (incomingGlobalWidgets !== undefined) {
    if (!isPlainObject(incomingGlobalWidgets)) {
      throw new Error("全局小组件设置格式不正确");
    }
    data.globalWidgets = WidgetUtils.normalizeGlobalWidgets(
      incomingGlobalWidgets,
    );
  }
  if (!isPlainObject(data.globalWidgets)) {
    data.globalWidgets = buildDefaultGlobalWidgets();
  }

  // 保存配置项（不包含全局配置）
  data.profiles[profileId].config = profileConfig;
  saveConfig(data);
}

function saveCurrentConfig(newConfig) {
  const data = readConfig();
  const currentProfile = data.currentProfile || "default";

  if (data.profiles && hasOwn(data.profiles, currentProfile)) {
    saveProfileConfig(currentProfile, newConfig);
  }
}

/**
 * 获取所有配置列表
 * @returns {Array} 配置列表 [{ id, name, isDefault, isCurrent }]
 */
function getProfileList() {
  const data = readConfig();
  const profiles = data.profiles || {};
  const currentProfile = data.currentProfile || "default";

  return Object.keys(profiles).map((id) => ({
    id,
    name: profiles[id].name,
    isDefault: profiles[id].isDefault || false,
    isCurrent: id === currentProfile,
  }));
}

/**
 * 切换配置
 * @param {string} profileId - 要切换到的配置ID
 * @returns {Object} 切换后的配置对象
 */
function switchProfile(profileId) {
  const data = readConfig();

  if (
    typeof profileId !== "string" ||
    !data.profiles ||
    !hasOwn(data.profiles, profileId)
  ) {
    throw new Error(`配置 "${profileId}" 不存在`);
  }

  data.currentProfile = profileId;
  saveConfig(data);

  const config = { ...data.profiles[profileId].config };
  config.isFirstLaunch =
    data.isFirstLaunch !== undefined ? data.isFirstLaunch : true;
  return attachGlobalWidgets(data, config);
}

/**
 * 新建配置
 * @param {string} name - 配置名称
 * @returns {Object} 新配置的信息 { id, name }
 */
function createProfile(name) {
  const data = readConfig();
  const normalizedName = validateProfileName(name, data);

  // 生成唯一ID
  const id = generateProfileId();

  // 使用默认配置作为新配置的模板（不包含全局配置项）
  const defaultConfigData = readDefaultConfig();
  const { isFirstLaunch, globalWidgets, ...profileConfig } = defaultConfigData;

  data.profiles = data.profiles || {};
  data.profiles[id] = {
    name: normalizedName,
    isDefault: false,
    config: { ...profileConfig },
  };

  saveConfig(data);

  return { id, name: normalizedName };
}

/**
 * 重命名配置
 * @param {string} profileId - 配置ID
 * @param {string} newName - 新名称
 */
function renameProfile(profileId, newName) {
  const data = readConfig();

  if (
    typeof profileId !== "string" ||
    !data.profiles ||
    !hasOwn(data.profiles, profileId)
  ) {
    throw new Error(`配置 "${profileId}" 不存在`);
  }

  if (data.profiles[profileId].isDefault) {
    throw new Error("默认配置不能重命名");
  }

  data.profiles[profileId].name = validateProfileName(
    newName,
    data,
    profileId,
  );
  saveConfig(data);
}

/**
 * 复制配置
 * @param {string} profileId - 要复制的配置ID
 * @returns {Object} 新配置的信息 { id, name }
 */
function duplicateProfile(profileId) {
  const data = readConfig();

  if (
    typeof profileId !== "string" ||
    !data.profiles ||
    !hasOwn(data.profiles, profileId)
  ) {
    throw new Error(`配置 "${profileId}" 不存在`);
  }

  const sourceProfile = data.profiles[profileId];
  const newId = generateProfileId();
  const suffix = " 副本";
  const baseName = String(sourceProfile.name || "配置").slice(
    0,
    80 - suffix.length,
  );
  const newName = `${baseName}${suffix}`;

  // 复制配置时不包含全局配置项（如果存在）
  const {
    isFirstLaunch,
    globalWidgets,
    ...profileConfig
  } = sourceProfile.config;

  data.profiles[newId] = {
    name: newName,
    isDefault: false,
    config: { ...profileConfig },
  };

  saveConfig(data);

  return { id: newId, name: newName };
}

/**
 * 删除配置
 * @param {string} profileId - 要删除的配置ID
 */
function deleteProfile(profileId) {
  const data = readConfig();

  if (
    typeof profileId !== "string" ||
    !data.profiles ||
    !hasOwn(data.profiles, profileId)
  ) {
    throw new Error(`配置 "${profileId}" 不存在`);
  }

  if (data.profiles[profileId].isDefault) {
    throw new Error("默认配置不能删除");
  }

  // 如果删除的是当前配置，切换到默认配置
  if (data.currentProfile === profileId) {
    data.currentProfile = "default";
  }

  delete data.profiles[profileId];
  saveConfig(data);
}

/**
 * 重置配置为默认值
 * @returns {Object} 默认配置对象
 */
function resetConfig() {
  const defaultConfig = readDefaultConfig();
  const { isFirstLaunch, globalWidgets, ...profileConfig } = defaultConfig;

  const data = {
    isFirstLaunch: isFirstLaunch !== undefined ? isFirstLaunch : true,
    currentProfile: "default",
    profiles: {
      default: {
        name: "默认配置",
        isDefault: true,
        config: profileConfig,
      },
    },
    globalWidgets: buildDefaultGlobalWidgets(),
    _comment: "配置文件支持多个配置切换。默认配置不可删除和修改名称。",
  };
  saveConfig(data);
  return attachGlobalWidgets(data, defaultConfig);
}

/**
 * 获取配置目录路径
 * @returns {string} 配置目录路径
 */
function getConfigDir() {
  return CONFIG_DIR;
}

/**
 * 获取配置文件路径
 * @returns {string} 配置文件路径
 */
function getConfigFile() {
  return CONFIG_FILE;
}

module.exports = {
  ensureConfigDir,
  readDefaultConfig,
  readConfig,
  saveConfig,
  getCurrentConfig,
  getEffectiveConfig,
  getCurrentProfileId,
  saveCurrentConfig,
  saveProfileConfig,
  getProfileList,
  switchProfile,
  createProfile,
  renameProfile,
  duplicateProfile,
  deleteProfile,
  resetConfig,
  getConfigDir,
  getConfigFile,
};
