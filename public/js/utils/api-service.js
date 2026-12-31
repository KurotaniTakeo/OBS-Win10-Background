/**
 * API服务 - 处理与后端的所有通信
 */
class ApiService {
  constructor(apiBaseUrl) {
    this.apiBaseUrl = apiBaseUrl;
  }

  /**
   * 从后端加载配置
   * @returns {Promise<Object>} 配置对象
   */
  async loadConfig() {
    const response = await fetch(`${this.apiBaseUrl}/config?t=${Date.now()}`);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const loadedConfig = await response.json();
    this.lastProfileId =
      response.headers.get("X-Profile-Id") || this.lastProfileId || "default";
    return loadedConfig;
  }

  /**
   * 保存配置到服务器
   * @param {Object} config - 配置对象
   * @returns {Promise<Object>} 服务器响应
   */
  _buildConfigPayload(config, profileId, options = {}) {
    const payload =
      typeof profileId === "string" && profileId
        ? { profileId, config }
        : config;
    if (
      typeof profileId === "string" &&
      profileId &&
      options.globalWidgets !== undefined
    ) {
      payload.globalWidgets = options.globalWidgets;
    }
    return payload;
  }

  async saveConfig(config, profileId, options = {}) {
    const payload = this._buildConfigPayload(config, profileId, options);
    const response = await fetch(`${this.apiBaseUrl}/config`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      ...(options.keepalive ? { keepalive: true } : {}),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * 将配置页草稿应用到 OBS 场景（不写入磁盘）
   */
  async applyConfig(config, profileId, options = {}) {
    const payload = this._buildConfigPayload(config, profileId, options);
    const response = await fetch(`${this.apiBaseUrl}/config/apply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      ...(options.keepalive ? { keepalive: true } : {}),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * 将已应用场景配置回滚到最近一次已保存配置
   */
  async revertAppliedConfig(options = {}) {
    const response = await fetch(`${this.apiBaseUrl}/config/revert-applied`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
      ...(options.keepalive ? { keepalive: true } : {}),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * 重置配置到默认值
   * @returns {Promise<Object>} 服务器响应
   */
  async resetConfig() {
    const response = await fetch(`${this.apiBaseUrl}/config/reset`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error("恢复默认配置失败");
    }

    return await response.json();
  }

  /**
   * 读取配置页全局设置
   * @returns {Promise<{preferences: Object, server: Object}>}
   */
  async getPreferences() {
    const response = await fetch(
      `${this.apiBaseUrl}/preferences?t=${Date.now()}`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 保存部分全局设置
   * @param {Object} updates
   * @returns {Promise<{preferences: Object, server: Object}>}
   */
  async updatePreferences(updates) {
    const response = await fetch(`${this.apiBaseUrl}/preferences`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences: updates }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        result.message || `HTTP ${response.status}: ${response.statusText}`,
      );
    }
    return result;
  }

  /**
   * 请求重启本地服务（用于应用新端口）
   * @returns {Promise<Object>}
   */
  async restartServer() {
    const response = await fetch(`${this.apiBaseUrl}/server/restart`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || `HTTP ${response.status}: ${response.statusText}`,
      );
    }
    return result;
  }

  /**
   * 获取当前版本信息
   * @returns {Promise<{version: string, repo: string, platform: string} | null>}
   */
  async getVersion() {
    const response = await fetch(
      `${this.apiBaseUrl}/version?t=${Date.now()}`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 检查是否有可用更新
   * @returns {Promise<Object>} 更新检查结果
   */
  async checkUpdate() {
    const response = await fetch(
      `${this.apiBaseUrl}/check-update?t=${Date.now()}`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 应用更新
   * @returns {Promise<Object>} 更新结果
   */
  async applyUpdate() {
    const response = await fetch(`${this.apiBaseUrl}/apply-update`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) {
      throw new Error(result.message || `HTTP ${response.status}: ${response.statusText}`);
    }
    return result;
  }

  /**
   * 获取所有配置列表
   * @returns {Promise<Array>} 配置列表
   */
  async getProfiles() {
    const response = await fetch(
      `${this.apiBaseUrl}/profiles?t=${Date.now()}`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    const result = await response.json();
    return result.profiles || [];
  }

  /**
   * 切换配置
   * @param {string} profileId - 配置ID
   * @returns {Promise<Object>} 切换后的配置
   */
  async switchProfile(profileId) {
    const response = await fetch(`${this.apiBaseUrl}/profiles/switch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profileId }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const result = await response.json();
    return result.config;
  }

  /**
   * 新建配置
   * @param {string} name - 配置名称
   * @returns {Promise<Object>} 新建的配置信息 { id, name }
   */
  async createProfile(name) {
    const response = await fetch(`${this.apiBaseUrl}/profiles/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const result = await response.json();
    return result.profile;
  }

  /**
   * 重命名配置
   * @param {string} profileId - 配置ID
   * @param {string} newName - 新名称
   * @returns {Promise<Object>} 服务器响应
   */
  async renameProfile(profileId, newName) {
    const response = await fetch(`${this.apiBaseUrl}/profiles/rename`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profileId, newName }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * 复制配置
   * @param {string} profileId - 配置ID
   * @returns {Promise<Object>} 新配置信息 { id, name }
   */
  async duplicateProfile(profileId) {
    const response = await fetch(`${this.apiBaseUrl}/profiles/duplicate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profileId }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const result = await response.json();
    return result.profile;
  }

  /**
   * 删除配置
   * @param {string} profileId - 配置ID
   * @returns {Promise<Object>} 服务器响应
   */
  async deleteProfile(profileId) {
    const response = await fetch(`${this.apiBaseUrl}/profiles/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profileId }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * 获取 Now Playing 运行状态与依赖信息
   * @returns {Promise<Object>}
   */
  async getNowPlayingStatus() {
    const response = await fetch(
      `${this.apiBaseUrl}/widgets/now-playing/status?t=${Date.now()}`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 重新检测 Now Playing 依赖
   * @returns {Promise<Object>}
   */
  async recheckNowPlaying() {
    const response = await fetch(
      `${this.apiBaseUrl}/widgets/now-playing/recheck`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 获取弹幕数据源状态
   * @returns {Promise<Object>}
   */
  async getDanmakuStatus() {
    const response = await fetch(
      `${this.apiBaseUrl}/widgets/danmaku/status?t=${Date.now()}`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 重新连接弹幕数据源
   * @returns {Promise<Object>}
   */
  async recheckDanmaku() {
    const response = await fetch(
      `${this.apiBaseUrl}/widgets/danmaku/recheck`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 获取 Oopz 本地语音状态
   * @returns {Promise<Object>}
   */
  async getOopzState() {
    const response = await fetch(
      `${this.apiBaseUrl}/widgets/oopz/state?t=${Date.now()}`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 重新连接 Oopz 本地语音通道
   * @returns {Promise<Object>}
   */
  async recheckOopz() {
    const response = await fetch(
      `${this.apiBaseUrl}/widgets/oopz/recheck`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }

  /**
   * 清除当前配置档案与房间的弹幕持久化记录
   * @returns {Promise<{success: boolean, cleared: number}>}
   */
  async clearDanmakuHistory() {
    const response = await fetch(
      `${this.apiBaseUrl}/widgets/danmaku/history/clear`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.json();
  }
}
