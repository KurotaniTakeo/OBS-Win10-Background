/**
 * 配置API路由
 * 处理配置文件相关的请求
 */

const widgetEvents = require("../widgets/events");
const {
  getCurrentConfig,
  getCurrentProfileId,
  saveCurrentConfig,
  saveProfileConfig,
  resetConfig,
  getProfileList,
  switchProfile,
  createProfile,
  renameProfile,
  duplicateProfile,
  deleteProfile,
} = require("../config/manager");
const {
  getAppliedConfig,
  getAppliedProfileId,
  applyConfigDraft,
  revertAppliedToSaved,
} = require("../config/applied-state");

const { createLogger } = require("../utils/logger");

const log = createLogger("config");
const MAX_BODY_BYTES = 1024 * 1024;
let configChangeListener = null;

function setConfigChangeListener(listener) {
  configChangeListener = typeof listener === "function" ? listener : null;
}

function notifyConfigUpdated(profileId) {
  const payload = { profileId };
  widgetEvents.broadcastConfigUpdated(payload);
  if (!configChangeListener) return;
  try {
    configChangeListener(getAppliedConfig(), payload);
  } catch (error) {
    log.error("同步数据源配置失败", error);
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function getErrorStatus(error) {
  if (error && error.statusCode) return error.statusCode;
  const message = String((error && error.message) || "");
  if (message.includes("不存在")) return 404;
  if (
    message.includes("不能") ||
    message.includes("必须") ||
    message.includes("格式") ||
    message.includes("同名") ||
    message.includes("缺少") ||
    message.includes("超过")
  ) {
    return 400;
  }
  return 500;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let totalBytes = 0;
    let finished = false;

    const fail = (error) => {
      if (finished) return;
      finished = true;
      if (error.statusCode === 413) {
        req.resume();
      }
      reject(error);
    };

    req.on("data", (chunk) => {
      if (finished) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const error = new Error("请求体过大");
        error.statusCode = 413;
        fail(error);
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

/**
 * 处理 GET /api/config 请求
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
function handleGetConfig(req, res) {
  try {
    const requestUrl = new URL(req.url || "/", "http://localhost");
    const useApplied = requestUrl.searchParams.get("applied") === "1";
    const profileId = useApplied ? getAppliedProfileId() : getCurrentProfileId();
    const config = useApplied ? getAppliedConfig() : getCurrentConfig();
    res.setHeader("X-Profile-Id", profileId);
    sendJson(res, 200, config);
  } catch (error) {
    log.error("配置读取失败", error);
    sendJson(res, 500, {
      success: false,
      message: "配置读取失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/config 请求
 * 支持两种请求体：
 * 1. { profileId, config } - 推荐格式，保存到指定配置档案
 * 2. 直接传入配置对象 - 兼容旧版，保存到当前激活档案
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
async function handleSaveConfig(req, res) {
  try {
    const payload = await readJsonBody(req);
    let savedProfileId = getCurrentProfileId();
    if (
      payload &&
      typeof payload === "object" &&
      !Array.isArray(payload) &&
      typeof payload.profileId === "string" &&
      payload.config &&
      typeof payload.config === "object" &&
      !Array.isArray(payload.config)
    ) {
      saveProfileConfig(
        payload.profileId,
        payload.config,
        payload.globalWidgets,
      );
      savedProfileId = payload.profileId;
    } else {
      saveCurrentConfig(payload);
    }
    log.debug(`配置已保存: ${savedProfileId}`);
    sendJson(res, 200, { success: true, message: "配置保存成功" });
  } catch (error) {
    log.error("配置保存失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "配置保存失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/config/apply 请求
 * 将配置页草稿应用到 OBS 场景（内存态），不写入 config.json。
 */
async function handleApplyConfig(req, res) {
  try {
    const payload = await readJsonBody(req);
    const result = applyConfigDraft(payload);
    if (result.changed) {
      notifyConfigUpdated(result.profileId);
    }
    log.debug(`配置已应用: ${result.profileId}`);
    sendJson(res, 200, {
      success: true,
      applied: result.changed,
      profileId: result.profileId,
    });
  } catch (error) {
    log.error("配置应用失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "配置应用失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/config/revert-applied 请求
 * 放弃未保存修改时，将已应用状态回滚到最近一次已保存配置。
 */
function handleRevertAppliedConfig(req, res) {
  try {
    const result = revertAppliedToSaved();
    if (result.changed) {
      notifyConfigUpdated(result.profileId);
    }
    log.debug(`已回滚应用到已保存配置: ${result.profileId}`);
    sendJson(res, 200, {
      success: true,
      reverted: result.changed,
      profileId: result.profileId,
    });
  } catch (error) {
    log.error("回滚已应用配置失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "回滚已应用配置失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/config/reset 请求
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
function handleResetConfig(req, res) {
  try {
    const defaultConfig = resetConfig();
    log.info("配置已恢复为默认值");
    sendJson(res, 200, {
      success: true,
      message: "配置已恢复为默认值",
      config: defaultConfig,
    });
  } catch (error) {
    log.error("恢复配置失败", error);
    sendJson(res, 500, {
      success: false,
      message: "恢复配置失败: " + error.message,
    });
  }
}

/**
 * 处理 GET /api/profiles 请求 - 获取所有配置列表
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
function handleGetProfiles(req, res) {
  try {
    const profiles = getProfileList();
    sendJson(res, 200, { success: true, profiles });
  } catch (error) {
    log.error("获取配置列表失败", error);
    sendJson(res, 500, {
      success: false,
      message: "获取配置列表失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/profiles/switch 请求 - 切换配置
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
async function handleSwitchProfile(req, res) {
  try {
    const { profileId } = await readJsonBody(req);
    const config = switchProfile(profileId);
    log.info(`已切换到配置: ${profileId}`);
    sendJson(res, 200, {
      success: true,
      message: "配置切换成功",
      profileId,
      config,
    });
  } catch (error) {
    log.error("配置切换失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "配置切换失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/profiles/create 请求 - 新建配置
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
async function handleCreateProfile(req, res) {
  try {
    const { name } = await readJsonBody(req);
    const profile = createProfile(name);
    log.info(`已创建配置: ${profile.name}`);
    sendJson(res, 200, {
      success: true,
      message: "配置创建成功",
      profile,
    });
  } catch (error) {
    log.error("配置创建失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "配置创建失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/profiles/rename 请求 - 重命名配置
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
async function handleRenameProfile(req, res) {
  try {
    const { profileId, newName } = await readJsonBody(req);
    renameProfile(profileId, newName);
    log.info(`配置已重命名: ${newName}`);
    sendJson(res, 200, { success: true, message: "配置重命名成功" });
  } catch (error) {
    log.error("配置重命名失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "配置重命名失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/profiles/duplicate 请求 - 复制配置
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
async function handleDuplicateProfile(req, res) {
  try {
    const { profileId } = await readJsonBody(req);
    const profile = duplicateProfile(profileId);
    log.info(`配置已复制: ${profile.name}`);
    sendJson(res, 200, {
      success: true,
      message: "配置复制成功",
      profile,
    });
  } catch (error) {
    log.error("配置复制失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "配置复制失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/profiles/delete 请求 - 删除配置
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 */
async function handleDeleteProfile(req, res) {
  try {
    const { profileId } = await readJsonBody(req);
    deleteProfile(profileId);
    log.info(`配置已删除: ${profileId}`);
    sendJson(res, 200, { success: true, message: "配置删除成功" });
  } catch (error) {
    log.error("配置删除失败", error);
    sendJson(res, getErrorStatus(error), {
      success: false,
      message: "配置删除失败: " + error.message,
    });
  }
}

module.exports = {
  setConfigChangeListener,
  handleGetConfig,
  handleSaveConfig,
  handleApplyConfig,
  handleRevertAppliedConfig,
  handleResetConfig,
  handleGetProfiles,
  handleSwitchProfile,
  handleCreateProfile,
  handleRenameProfile,
  handleDuplicateProfile,
  handleDeleteProfile,
};
