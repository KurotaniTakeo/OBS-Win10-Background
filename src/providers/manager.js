/**
 * 小组件数据源 Provider 管理器
 * 统一管理内置 Now Playing Provider 与弹幕 Provider，并将标准事件交给事件中心。
 */

const { createLogger } = require("../utils/logger");

const log = createLogger("providers");

class ProviderManager {
  constructor(options) {
    const opts = options || {};
    this.nowPlaying = opts.nowPlayingProvider || null;
    this.danmakuProviders = new Map();

    (opts.danmakuProviders || []).forEach((provider) => {
      if (!provider || !provider.id) return;
      this.registerDanmakuProvider(provider);
    });

    this.defaultDanmakuProviderId =
      opts.defaultDanmakuProviderId ||
      (this.danmakuProviders.keys().next().value || "");
    this.activeDanmakuProviderId = this.defaultDanmakuProviderId;
    this.handlers = {};
    this.configured = false;
  }

  registerDanmakuProvider(provider) {
    this.danmakuProviders.set(provider.id, provider);
    provider.onMessage = (event) => this.emitDanmaku(event);
    provider.onStatusChange = (status) => this.emitDanmakuStatus(status);
  }

  setHandlers(handlers) {
    this.handlers = handlers && typeof handlers === "object" ? handlers : {};
    if (this.nowPlaying) {
      this.nowPlaying.onChange = (state) => {
        if (typeof this.handlers.onNowPlaying === "function") {
          this.handlers.onNowPlaying(state);
        }
      };
    }
  }

  startNowPlaying() {
    if (this.nowPlaying) this.nowPlaying.start();
  }

  getDanmakuProvider(providerId) {
    if (providerId && this.danmakuProviders.has(providerId)) {
      return this.danmakuProviders.get(providerId);
    }
    return this.danmakuProviders.get(this.defaultDanmakuProviderId) || null;
  }

  /**
   * 读取配置并同步各 Provider 的连接状态。
   * 目前弹幕只支持 blivechat；后续新增弹幕机时按 provider 字段选择。
   */
  syncConfig(config) {
    const widgets =
      config && typeof config === "object" && config.widgets
        ? config.widgets
        : {};
    const danmaku =
      widgets.danmaku && typeof widgets.danmaku === "object"
        ? widgets.danmaku
        : {};
    const requestedProvider =
      typeof danmaku.provider === "string" && danmaku.provider
        ? danmaku.provider
        : this.defaultDanmakuProviderId;
    const selected = this.getDanmakuProvider(requestedProvider);
    this.activeDanmakuProviderId = selected
      ? selected.id
      : this.defaultDanmakuProviderId;
    this.configured = true;

    this.danmakuProviders.forEach((provider) => {
      if (provider === selected) {
        provider.configure(danmaku);
      } else {
        provider.stop();
      }
    });

    if (!selected) {
      log.warn("未找到可用的弹幕 Provider");
    }
  }

  getDanmakuStatus() {
    const provider = this.getDanmakuProvider(this.activeDanmakuProviderId);
    if (!provider) {
      return {
        state: "error",
        connected: false,
        message: "未注册可用的弹幕数据源",
        updatedAt: Date.now(),
      };
    }
    return provider.getStatus();
  }

  recheckDanmaku() {
    const provider = this.getDanmakuProvider(this.activeDanmakuProviderId);
    if (!provider) return this.getDanmakuStatus();
    return provider.recheck();
  }

  listProviders() {
    const list = [];
    if (this.nowPlaying) {
      list.push({
        id: this.nowPlaying.id,
        domain: this.nowPlaying.domain,
        label: this.nowPlaying.label,
      });
    }
    this.danmakuProviders.forEach((provider) => {
      list.push({
        id: provider.id,
        domain: provider.domain,
        label: provider.label,
      });
    });
    return list;
  }

  emitDanmaku(event) {
    if (typeof this.handlers.onDanmaku === "function") {
      this.handlers.onDanmaku(event);
    }
  }

  emitDanmakuStatus(status) {
    if (typeof this.handlers.onDanmakuStatus === "function") {
      this.handlers.onDanmakuStatus(status);
    }
  }

  stop() {
    this.danmakuProviders.forEach((provider) => {
      try {
        provider.stop();
      } catch (error) {
        log.error("停止弹幕 Provider 失败", error);
      }
    });
    if (this.nowPlaying) {
      try {
        this.nowPlaying.stop();
      } catch (error) {
        log.error("停止 Now Playing Provider 失败", error);
      }
    }
  }
}

module.exports = { ProviderManager };
