/**
 * 浏览器端日志工具
 * 默认输出 info 及以上级别；通过 URL 参数 ?logLevel=debug 或
 * localStorage.setItem("obsLogLevel", "debug") 开启调试日志
 */
(function (global) {
  "use strict";

  var LEVELS = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
  };

  function readConfiguredLevel() {
    try {
      var params = new URLSearchParams(global.location.search || "");
      var configured =
        params.get("logLevel") ||
        global.localStorage.getItem("obsLogLevel") ||
        "info";
      var normalized = String(configured).toLowerCase();
      return LEVELS[normalized] ? normalized : "info";
    } catch (error) {
      return "info";
    }
  }

  var currentLevel = readConfiguredLevel();

  function scope(name) {
    var prefix = "[OBS][" + name + "]";

    var write = function (level, args) {
      if (LEVELS[level] < LEVELS[currentLevel]) return;
      var method = console[level] || console.log;
      method.apply(console, [prefix].concat(Array.prototype.slice.call(args)));
    };

    return {
      debug: function () {
        write("debug", arguments);
      },
      info: function () {
        write("info", arguments);
      },
      warn: function () {
        write("warn", arguments);
      },
      error: function () {
        write("error", arguments);
      },
    };
  }

  function setLevel(level) {
    var normalized = String(level || "").toLowerCase();
    if (!LEVELS[normalized]) return false;
    currentLevel = normalized;
    try {
      global.localStorage.setItem("obsLogLevel", normalized);
    } catch (error) {
      // 忽略无痕模式等场景下的存储失败
    }
    return true;
  }

  global.ObsLog = {
    scope: scope,
    setLevel: setLevel,
    getLevel: function () {
      return currentLevel;
    },
  };
})(window);
