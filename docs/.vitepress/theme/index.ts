import type { Theme } from "vitepress";
import DefaultTheme from "vitepress/theme";
import { h } from "vue";
import VersionMenu from "./VersionMenu.vue";
import { isLatestOnly, LATEST_BASE } from "./versions";
import "./style.css";

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      "nav-bar-content-after": () => h(VersionMenu),
      "nav-screen-content-after": () => h(VersionMenu),
    }),
  enhanceApp({ router, siteData }) {
    const { base } = siteData.value;
    if (import.meta.env.SSR || base === LATEST_BASE) return;
    router.onBeforeRouteChange = (to) => {
      const page = to.slice(base.length);
      if (!isLatestOnly(page)) return;
      location.href = LATEST_BASE + page;
      return false;
    };
  },
} satisfies Theme;
