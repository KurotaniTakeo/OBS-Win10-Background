/**
 * 配置页图标字体选择
 * Segoe MDL2 Assets 不可用时，字体栈会自动回退到随项目内置的
 * Fluent UI System Icons 子集（W10 Config Icon Fallback）。
 */

class ConfigIconLibrary {
  static SEGOE = '"Segoe MDL2 Assets"';
  static FLUENT_FALLBACK = '"W10 Config Icon Fallback"';
  static segoeAvailable = null;
  static segoeCheckPromise = null;
  static currentPreference = "auto";

  static isWindowsPlatform() {
    try {
      const platform =
        (navigator.userAgentData && navigator.userAgentData.platform) ||
        navigator.platform ||
        "";
      return /win/i.test(platform);
    } catch (error) {
      return false;
    }
  }

  static detectSegoeMdl2() {
    if (ConfigIconLibrary.segoeAvailable !== null) {
      return Promise.resolve(ConfigIconLibrary.segoeAvailable);
    }
    if (ConfigIconLibrary.segoeCheckPromise) {
      return ConfigIconLibrary.segoeCheckPromise;
    }
    if (typeof FontFace !== "function" || !document.fonts) {
      ConfigIconLibrary.segoeAvailable =
        ConfigIconLibrary.isWindowsPlatform();
      return Promise.resolve(ConfigIconLibrary.segoeAvailable);
    }
    try {
      const probe = new FontFace(
        "W10 Segoe Probe",
        'local("Segoe MDL2 Assets")',
      );
      ConfigIconLibrary.segoeCheckPromise = probe
        .load()
        .then(() => {
          try {
            document.fonts.add(probe);
          } catch (error) {
            // 探测字体仅用于确认本机字体存在，失败不影响结果
          }
          ConfigIconLibrary.segoeAvailable = true;
          return true;
        })
        .catch(() => {
          ConfigIconLibrary.segoeAvailable = false;
          return false;
        });
    } catch (error) {
      ConfigIconLibrary.segoeAvailable =
        ConfigIconLibrary.isWindowsPlatform();
      ConfigIconLibrary.segoeCheckPromise = Promise.resolve(
        ConfigIconLibrary.segoeAvailable,
      );
    }
    return ConfigIconLibrary.segoeCheckPromise;
  }

  static resolveRendering(preference, segoeAvailable) {
    if (preference === "fluent") return "fluent";
    if (segoeAvailable === null || segoeAvailable === undefined) {
      return ConfigIconLibrary.isWindowsPlatform() ? "segoe" : "fluent";
    }
    return segoeAvailable ? "segoe" : "fluent";
  }

  static resolveFontStack(preference) {
    const segoe = ConfigIconLibrary.SEGOE;
    const fallback = ConfigIconLibrary.FLUENT_FALLBACK;
    if (preference === "fluent") {
      return `${fallback}, ${segoe}, "Segoe UI", sans-serif`;
    }
    // auto 与 segoe 都以 Segoe 优先；系统缺少字形时由浏览器自动落到内置字体
    return `${segoe}, ${fallback}, "Segoe UI", sans-serif`;
  }

  static applyPreference(preference) {
    const root = document.documentElement;
    const value = ["auto", "segoe", "fluent"].includes(preference)
      ? preference
      : "auto";
    root.style.setProperty(
      "--config-icon-font",
      ConfigIconLibrary.resolveFontStack(value),
    );
    ConfigIconLibrary.currentPreference = value;
    root.dataset.iconLibrary = value;
    root.dataset.iconRendering = ConfigIconLibrary.resolveRendering(
      value,
      ConfigIconLibrary.segoeAvailable,
    );

    if (value === "fluent") return;
    ConfigIconLibrary.detectSegoeMdl2().then((available) => {
      if (ConfigIconLibrary.currentPreference === "fluent") return;
      root.dataset.iconRendering =
        ConfigIconLibrary.resolveRendering(
          ConfigIconLibrary.currentPreference,
          available,
        );
    });
  }
}
