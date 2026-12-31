/**
 * 已应用配置状态
 * 与 configs/config.json 中已保存的配置分离，只保存在内存中。
 * 配置页可按“OBS 应用延迟”先应用草稿，自动保存稍后独立写入磁盘。
 */

const WidgetUtils = require("../../public/js/utils/widget-utils");
const {
  getCurrentProfileId,
  getEffectiveConfig,
  getProfileList,
} = require("./manager");

let appliedState = null;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function createValidationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createSavedState() {
  return {
    profileId: getCurrentProfileId(),
    config: clone(getEffectiveConfig()),
  };
}

function ensureState() {
  if (!appliedState) {
    appliedState = createSavedState();
  }
  return appliedState;
}

function statesEqual(a, b) {
  if (!a || !b) return false;
  if (a.profileId !== b.profileId) return false;
  return JSON.stringify(a.config) === JSON.stringify(b.config);
}

function resolveDraftConfig(config, globalWidgets) {
  if (!isPlainObject(config)) {
    throw createValidationError("配置内容格式不正确");
  }
  const copy = clone(config);
  const embeddedGlobalWidgets = copy.globalWidgets;
  delete copy.globalWidgets;
  const incomingGlobalWidgets =
    globalWidgets !== undefined ? globalWidgets : embeddedGlobalWidgets;

  if (incomingGlobalWidgets !== undefined) {
    if (!isPlainObject(incomingGlobalWidgets)) {
      throw createValidationError("全局小组件设置格式不正确");
    }
    copy.widgets = WidgetUtils.resolveWidgets(
      copy.widgets,
      incomingGlobalWidgets,
    );
  } else {
    copy.widgets = WidgetUtils.normalizeWidgets(copy.widgets);
  }
  return copy;
}

function getAppliedConfig() {
  return clone(ensureState().config);
}

function getAppliedProfileId() {
  return ensureState().profileId;
}

/**
 * 应用配置页草稿；不写入 config.json。
 * @param {Object} payload { profileId, config, globalWidgets }
 */
function applyConfigDraft(payload) {
  if (!isPlainObject(payload)) {
    throw createValidationError("配置内容格式不正确");
  }
  const profileId =
    typeof payload.profileId === "string" && payload.profileId
      ? payload.profileId
      : getCurrentProfileId();
  if (!getProfileList().some((profile) => profile.id === profileId)) {
    throw createValidationError(`配置 "${profileId}" 不存在`);
  }
  const config = resolveDraftConfig(payload.config, payload.globalWidgets);
  const next = { profileId, config };
  const changed = !statesEqual(ensureState(), next);
  if (changed) appliedState = next;
  return { changed, profileId };
}

/**
 * 将已应用状态回滚到最近一次已保存的当前配置。
 */
function revertAppliedToSaved() {
  const previous = ensureState();
  const next = createSavedState();
  const changed = !statesEqual(previous, next);
  if (changed) appliedState = next;
  return { changed, profileId: next.profileId };
}

module.exports = {
  getAppliedConfig,
  getAppliedProfileId,
  applyConfigDraft,
  revertAppliedToSaved,
};
