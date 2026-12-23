/**
 * 配置页 URL 路由
 * - 将左侧导航与真实 URL 路径同步（/config/appearance 等）
 * - 支持直达、刷新、浏览器前进后退与在新标签页打开
 */
class PageRouter {
  constructor() {
    this.routes = [
      {
        key: "appearance",
        pageId: "page-appearance",
        path: "/config/appearance",
        title: "全局外观设置",
      },
      {
        key: "sidebar",
        pageId: "page-sidebar",
        path: "/config/sidebar",
        title: "侧栏设置",
      },
      {
        key: "titlebar",
        pageId: "page-titlebar",
        path: "/config/titlebar",
        title: "标题栏设置",
      },
      {
        key: "widget-todo",
        pageId: "page-widget-todo",
        path: "/config/widgets/todo",
        title: "Todolist 计划清单",
      },
      {
        key: "widget-now-playing",
        pageId: "page-widget-now-playing",
        path: "/config/widgets/now-playing",
        title: "Now Playing 正在播放",
      },
      {
        key: "about",
        pageId: "page-about",
        path: "/config/about",
        title: "关于",
      },
    ];

    this.defaultRoute = this.routes[0];
    this.routeByKey = new Map(this.routes.map((route) => [route.key, route]));
    this.routeByPath = new Map(this.routes.map((route) => [route.path, route]));

    this.nav = document.getElementById("config-nav");
    this.navItems = Array.from(
      document.querySelectorAll(".config-nav-item[data-route]"),
    );
    this.pages = Array.from(document.querySelectorAll(".config-page"));
    this.groupToggles = Array.from(
      document.querySelectorAll(".config-nav-group-toggle[aria-controls]"),
    );

    this.currentRoute = null;
    this.initialized = false;
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;

    this.bindGroupToggles();
    this.bindNavClicks();
    window.addEventListener("popstate", () => this.syncFromLocation());

    this.syncFromLocation();
  }

  normalizePath(pathname) {
    let path = pathname || "/";
    if (path.length > 1) {
      path = path.replace(/\/+$/, "");
    }
    return path || "/";
  }

  resolveRoute(pathname) {
    const normalized = this.normalizePath(pathname);
    const canonical = normalized === "/config" ? this.defaultRoute.path : normalized;
    return this.routeByPath.get(canonical) || null;
  }

  buildUrl(path) {
    return `${path}${window.location.search}`;
  }

  replaceUrl(path) {
    window.history.replaceState(null, "", this.buildUrl(path));
  }

  syncFromLocation() {
    const pathname = window.location.pathname;
    const route = this.resolveRoute(pathname) || this.defaultRoute;

    if (pathname !== route.path) {
      this.replaceUrl(route.path);
    }

    this.applyRoute(route);
  }

  navigate(routeKey, options = {}) {
    const route = this.routeByKey.get(routeKey);
    if (!route) return false;

    if (this.currentRoute && this.currentRoute.key === route.key) {
      return true;
    }

    const url = this.buildUrl(route.path);
    if (options.replace) {
      window.history.replaceState(null, "", url);
    } else {
      window.history.pushState(null, "", url);
    }

    this.applyRoute(route);
    return true;
  }

  applyRoute(route) {
    const previousRoute = this.currentRoute;
    this.currentRoute = route;

    if (this.nav) {
      this.nav
        .querySelectorAll(".config-nav-item.active")
        .forEach((item) => item.classList.remove("active"));
    }

    this.pages.forEach((page) => {
      page.classList.toggle("active", page.id === route.pageId);
    });

    const activeItem = this.navItems.find(
      (item) => item.dataset.route === route.key,
    );
    if (activeItem) {
      activeItem.classList.add("active");

      const subnav = activeItem.closest(".config-nav-subnav");
      if (subnav) {
        const groupToggle = subnav.previousElementSibling;
        if (
          groupToggle &&
          groupToggle.classList.contains("config-nav-group-toggle")
        ) {
          subnav.hidden = false;
          groupToggle.classList.add("active", "is-open");
          groupToggle.setAttribute("aria-expanded", "true");
        }
      }
    }

    document.title = `${route.title} - OBS Windows 10 Background`;

    window.dispatchEvent(
      new CustomEvent("config:pagechange", {
        detail: {
          route: route.key,
          pageId: route.pageId,
          previousRoute: previousRoute ? previousRoute.key : null,
        },
      }),
    );
  }

  bindNavClicks() {
    this.navItems.forEach((item) => {
      item.addEventListener("click", (event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }

        const routeKey = item.dataset.route;
        if (!routeKey) return;

        event.preventDefault();
        this.navigate(routeKey);
      });
    });
  }

  bindGroupToggles() {
    this.groupToggles.forEach((toggle) => {
      const subnav = document.getElementById(toggle.getAttribute("aria-controls"));
      if (!subnav) return;

      toggle.addEventListener("click", () => {
        const willOpen = subnav.hidden;
        subnav.hidden = !willOpen;
        toggle.classList.toggle("is-open", willOpen);
        toggle.setAttribute("aria-expanded", String(willOpen));
      });
    });
  }
}
