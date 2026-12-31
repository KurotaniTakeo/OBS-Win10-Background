/**
 * Now Playing 内置 Provider
 * 将现有 NowPlayingService 包装成统一数据源；后续可注册其他 Now Playing Provider。
 */

const { NowPlayingService } = require("../widgets/now-playing");

class NowPlayingProvider {
  constructor(options) {
    this.id = "system";
    this.domain = "now-playing";
    this.label = "本机系统";
    this.service = new NowPlayingService(options);
  }

  set onChange(handler) {
    this.service.onChange = handler;
  }

  start() {
    this.service.start();
  }

  stop() {
    this.service.stop();
  }

  getState() {
    return this.service.getState();
  }

  getStatus() {
    const status = this.service.getStatus();
    return {
      ...status,
      provider: this.id,
      label: this.label,
    };
  }

  recheck() {
    return {
      ...this.service.recheck(),
      provider: this.id,
      label: this.label,
    };
  }

  getArtwork(artworkId) {
    return this.service.getArtwork(artworkId);
  }
}

module.exports = { NowPlayingProvider };
