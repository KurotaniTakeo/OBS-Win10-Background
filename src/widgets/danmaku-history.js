/**
 * 弹幕历史记录存储
 * 按「配置档案 + 数据源 + 房间号」隔离，仅保存最近一批真实事件；
 * 写入独立文件，避免高频消息触发放置配置保存与 SSE 配置更新。
 */

const fs = require("fs");
const path = require("path");
const { createLogger } = require("../utils/logger");

const log = createLogger("danmaku-history");

const MAX_EVENTS_PER_PARTITION = 200;
const MAX_PARTITIONS = 16;
const SAVE_DELAY_MS = 350;
const ALLOWED_KINDS = new Set([
  "chat",
  "gift",
  "guard",
  "superchat",
  "superchat-delete",
  "translation",
]);
const UNIQUE_KINDS = new Set(["chat", "gift", "guard", "superchat"]);

function cloneEvent(event) {
  try {
    return JSON.parse(JSON.stringify(event));
  } catch (error) {
    return null;
  }
}

function sanitizeEvents(list) {
  if (!Array.isArray(list)) return [];
  const events = [];
  list.forEach((item) => {
    if (!item || typeof item !== "object" || !ALLOWED_KINDS.has(item.kind)) {
      return;
    }
    const receivedAt = Number(item.receivedAt);
    const copy = cloneEvent(item);
    if (!copy) return;
    copy.receivedAt =
      Number.isFinite(receivedAt) && receivedAt > 0 ? receivedAt : Date.now();
    events.push(copy);
  });
  return events.slice(-MAX_EVENTS_PER_PARTITION);
}

class DanmakuHistory {
  constructor(options) {
    const opts = options || {};
    this.filePath = opts.filePath;
    this.getProfileId =
      typeof opts.getProfileId === "function" ? opts.getProfileId : () => "default";
    this.maxEvents = opts.maxEvents || MAX_EVENTS_PER_PARTITION;
    this.partitions = {};
    this.active = null;
    this.seenIds = new Set();
    this.saveTimer = null;
    this.dirty = false;
    this.load();
    process.once("exit", () => {
      this.flush();
    });
  }

  load() {
    if (!this.filePath || !fs.existsSync(this.filePath)) return;
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(raw);
      const partitions =
        data && typeof data === "object" && data.partitions
          ? data.partitions
          : {};
      Object.keys(partitions).forEach((key) => {
        if (key === "__proto__" || key === "constructor" || key === "prototype") {
          return;
        }
        const item = partitions[key];
        if (!item || typeof item !== "object") return;
        this.partitions[key] = {
          updatedAt: Number(item.updatedAt) || 0,
          events: sanitizeEvents(item.events),
        };
      });
    } catch (error) {
      log.warn("弹幕历史文件无法解析，已按空记录处理:", error.message);
      this.partitions = {};
    }
  }

  normalizeConfig(config) {
    const widgets =
      config && typeof config === "object" && config.widgets
        ? config.widgets
        : {};
    const danmaku =
      widgets.danmaku && typeof widgets.danmaku === "object"
        ? widgets.danmaku
        : {};
    const provider =
      typeof danmaku.provider === "string" && danmaku.provider
        ? danmaku.provider
        : "blivechat";
    const rawRoom =
      typeof danmaku.roomId === "string" || typeof danmaku.roomId === "number"
        ? String(danmaku.roomId)
        : "";
    const roomId = rawRoom.replace(/\D/g, "").slice(0, 12);
    const blivechatUrl =
      (typeof danmaku.blivechatUrl === "string" &&
        danmaku.blivechatUrl.trim()) ||
      "ws://127.0.0.1:12450/api/chat";
    let profileId = "default";
    try {
      profileId = String(this.getProfileId() || "default");
    } catch (error) {
      profileId = "default";
    }
    return {
      profileId,
      provider,
      roomId,
      blivechatUrl,
      key: `${profileId}|${provider}|${blivechatUrl}|${roomId}`,
      enabled: danmaku.enabled === true,
      persist: danmaku.persistHistory === true,
    };
  }

  /**
   * 确保活动分区存在于 partitions 中；分区被裁剪或替换后重新挂回，
   * 避免后续 record 写入脱离持久化对象的过期引用。
   */
  ensureActivePartition() {
    const active = this.active;
    if (!active || !active.persist) return null;
    let partition = this.partitions[active.key];
    if (
      !partition ||
      partition !== active.partition ||
      !Array.isArray(partition.events)
    ) {
      const previous = active.partition;
      if (!partition) {
        partition =
          previous && Array.isArray(previous.events)
            ? previous
            : { updatedAt: 0, events: [] };
        this.partitions[active.key] = partition;
      }
      active.partition = partition;
      this.rebuildSeenIds();
    }
    return active.partition;
  }

  rebuildSeenIds() {
    this.seenIds = new Set();
    if (!this.active || !this.active.partition) return;
    this.active.partition.events.forEach((event) => {
      if (UNIQUE_KINDS.has(event.kind) && event.id) {
        this.seenIds.add(String(event.id));
      }
    });
  }

  syncConfig(config) {
    const next = this.normalizeConfig(config);
    const previousKey = this.active ? this.active.key : "";
    const previousPersist = !!(this.active && this.active.persist);
    const keyChanged = previousKey !== next.key;

    if (!next.persist) {
      let dirty = false;
      const keysToDelete = [next.key];
      if (previousPersist && previousKey && previousKey !== next.key) {
        keysToDelete.push(previousKey);
      }
      keysToDelete.forEach((key) => {
        if (this.partitions[key]) {
          delete this.partitions[key];
          dirty = true;
        }
      });
      if (dirty) this.markDirty();
      this.active = {
        profileId: next.profileId,
        key: next.key,
        provider: next.provider,
        roomId: next.roomId,
        blivechatUrl: next.blivechatUrl,
        enabled: next.enabled,
        persist: false,
        partition: null,
      };
      this.seenIds = new Set();
      return keyChanged || previousPersist;
    }

    let partition = this.partitions[next.key];
    if (!partition) {
      partition = { updatedAt: 0, events: [] };
      this.partitions[next.key] = partition;
    }
    this.active = {
      profileId: next.profileId,
      key: next.key,
      provider: next.provider,
      roomId: next.roomId,
      blivechatUrl: next.blivechatUrl,
      enabled: next.enabled,
      persist: true,
      partition,
    };
    if (keyChanged || !previousPersist) {
      this.rebuildSeenIds();
      return true;
    }
    return false;
  }

  record(event) {
    if (!this.active || !this.active.persist || !this.active.enabled) {
      return false;
    }
    if (!event || typeof event !== "object" || !ALLOWED_KINDS.has(event.kind)) {
      return false;
    }
    const copy = cloneEvent(event);
    if (!copy) return false;
    const partition = this.ensureActivePartition();
    if (!partition) return false;
    if (copy.kind === "translation") {
      const target = partition.events.find(
        (item) =>
          item &&
          item.kind !== "translation" &&
          String(item.id) === String(copy.id),
      );
      if (!target) return false;
      target.content =
        target.content && typeof target.content === "object"
          ? target.content
          : {};
      target.content.translation = copy.translation;
      partition.updatedAt = Date.now();
      this.markDirty();
      return true;
    }
    if (copy.kind === "superchat-delete") {
      const ids = new Set(
        (Array.isArray(copy.ids) ? copy.ids : []).map((id) => String(id)),
      );
      const before = partition.events.length;
      partition.events = partition.events.filter(
        (item) =>
          !(item && item.kind === "superchat" && ids.has(String(item.id))),
      );
      if (partition.events.length === before) return false;
      this.rebuildSeenIds();
      partition.updatedAt = Date.now();
      this.markDirty();
      return true;
    }
    const unique = UNIQUE_KINDS.has(copy.kind) && copy.id;
    if (unique) {
      const id = String(copy.id);
      if (this.seenIds.has(id)) return false;
      this.seenIds.add(id);
    }
    copy.receivedAt = Date.now();
    partition.events.push(copy);
    if (partition.events.length > this.maxEvents) {
      partition.events.splice(0, partition.events.length - this.maxEvents);
      if (unique) this.rebuildSeenIds();
    }
    partition.updatedAt = copy.receivedAt;
    this.markDirty();
    return true;
  }

  clearActive() {
    const active = this.active;
    if (!active || !active.persist || !active.partition) return 0;
    const cleared = active.partition.events.length;
    const fresh = { updatedAt: 0, events: [] };
    this.partitions[active.key] = fresh;
    active.partition = fresh;
    this.seenIds = new Set();
    this.markDirty();
    this.flush();
    return cleared;
  }

  getSnapshot() {
    const active = this.active;
    if (!active) {
      return {
        profileId: "",
        provider: "",
        roomId: "",
        blivechatUrl: "",
        persist: false,
        events: [],
      };
    }
    if (!active.persist || !active.partition) {
      return {
        profileId: active.profileId || "",
        provider: active.provider,
        roomId: active.roomId,
        blivechatUrl: active.blivechatUrl || "",
        persist: false,
        events: [],
      };
    }
    return {
      profileId: active.profileId || "",
      provider: active.provider,
      roomId: active.roomId,
      blivechatUrl: active.blivechatUrl || "",
      persist: true,
      events: active.partition.events
        .map(cloneEvent)
        .filter((item) => item !== null),
    };
  }

  markDirty() {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flush();
    }, SAVE_DELAY_MS);
    if (typeof this.saveTimer.unref === "function") {
      this.saveTimer.unref();
    }
  }

  prunePartitions() {
    const activeKey =
      this.active && this.active.persist ? this.active.key : "";
    const keys = Object.keys(this.partitions).filter(
      (key) => key !== activeKey,
    );
    const overflow = Object.keys(this.partitions).length - MAX_PARTITIONS;
    if (overflow <= 0) return;
    keys
      .sort(
        (a, b) =>
          (this.partitions[b].updatedAt || 0) -
          (this.partitions[a].updatedAt || 0),
      )
      .slice(overflow)
      .forEach((key) => {
        delete this.partitions[key];
      });
  }

  flush() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.dirty || !this.filePath) return;
    this.dirty = false;
    try {
      this.prunePartitions();
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const payload = JSON.stringify(
        { version: 1, partitions: this.partitions },
        null,
        2,
      );
      const tempFile = `${this.filePath}.tmp`;
      fs.writeFileSync(tempFile, payload, "utf8");
      try {
        fs.renameSync(tempFile, this.filePath);
      } catch (error) {
        if (fs.existsSync(this.filePath)) {
          fs.copyFileSync(tempFile, this.filePath);
          fs.unlinkSync(tempFile);
        } else {
          fs.unlinkSync(tempFile);
          throw error;
        }
      }
    } catch (error) {
      this.dirty = true;
      log.warn("保存弹幕历史失败:", error.message);
      if (!this.saveTimer) {
        this.saveTimer = setTimeout(() => {
          this.saveTimer = null;
          this.flush();
        }, 2000);
        if (typeof this.saveTimer.unref === "function") {
          this.saveTimer.unref();
        }
      }
    }
  }
}

module.exports = { DanmakuHistory };
