import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Outlet, useLocation, useNavigation } from "react-router";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import AppLayout, { type AppLayoutProps } from "@cloudscape-design/components/app-layout";
import BreadcrumbGroup from "@cloudscape-design/components/breadcrumb-group";
import Flashbar from "@cloudscape-design/components/flashbar";
import Box from "@cloudscape-design/components/box";
import Link from "@cloudscape-design/components/link";
import SideNavigation from "@cloudscape-design/components/side-navigation";
import SplitPanel from "@cloudscape-design/components/split-panel";
import TopNavigation, {
  type TopNavigationProps,
} from "@cloudscape-design/components/top-navigation";
import { REGIONS } from "@server/constants.ts";
import {
  APP_NAME,
  HOME_PATH,
  LOADING_PLACEHOLDER,
  LOGO_PATH,
  MAIN_CONTENT_ID,
  PHONE_MAX_WIDTH_PX,
  REGION_HELP_TEXT,
  REGION_HELP_URL,
  SETTINGS_PATH,
  SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX,
  SKIP_LINK_TEXT,
  SPLIT_PANEL_PHONE_HEIGHT_RATIO,
  SPLIT_PANEL_SIDE_WIDTH_PX,
} from "./constants.ts";
import {
  COLOR_PREFERENCE_IDS,
  COLOR_PREFERENCES,
  isColorPreference,
  useColorPreference,
} from "./colorMode.ts";
import { PageSpinner } from "./components/PageState.tsx";
import { ServiceSearch } from "./components/ServiceSearch.tsx";
import { FlociDown, ServerDown } from "./components/Unavailable.tsx";
import { pageTitle, useBreadcrumbItems } from "./hooks/useBreadcrumbs.ts";
import { useConfig } from "./hooks/useConfig.ts";
import {
  useFlociStatus,
  useRefetchFailedWhenFlociReturns,
  type FlociState,
} from "./hooks/useFlociStatus.ts";
import { useFollow } from "./hooks/useFollow.ts";
import { useFullWidthContent } from "./hooks/useFullWidth.ts";
import { useHelpPanelContent } from "./hooks/useHelpPanel.ts";
import { useNotifications } from "./hooks/useNotify.ts";
import { useChosenRegion, useSwitchRegion } from "./hooks/useRegion.ts";
import { useSideNavigation } from "./hooks/useSideNavigation.ts";
import { useSplitPanelContent } from "./hooks/useSplitPanel.ts";
import { useRecordRecentPage } from "./recentPages.ts";
import { readStorage, writeStorage } from "./storage.ts";
import "./Layout.css";

const TOP_NAVIGATION_ID = "top-nav";
// Above Cloudscape's AppLayout
const TOP_NAVIGATION_LAYER = 1002;

const topNavigationStyle = {
  position: "sticky",
  top: 0,
  zIndex: TOP_NAVIGATION_LAYER,
} as const;

const skipLinkStyle = { zIndex: TOP_NAVIGATION_LAYER + 1 };

const FLOCI_STATUS: Record<
  FlociState,
  { text: string; icon: TopNavigationProps.Utility["iconName"] }
> = {
  checking: { text: "Floci", icon: "status-pending" },
  running: { text: "Floci · Running", icon: "status-positive" },
  down: { text: "Floci · Unreachable", icon: "status-negative" },
};

const COLOR_MODE_TITLE = "Appearance";
const REGION_TITLE = "Region";
const SETTINGS_TITLE = "Settings";
const REGION_HELP_ID = "region-help";
const REGION_RESET_ID = "region-reset";
const REGION_SWITCH_BACK_TEXT = "Switch to";
const REGION_LIST_ID = "region-list";
const SIDEBAR_STORAGE_KEY = "localconsole:sidebar-open";
const SIDEBAR_OPEN_VALUE = String(true);

const PHONE_QUERY = `(max-width: ${PHONE_MAX_WIDTH_PX}px)`;
const isPhone = () => window.matchMedia(PHONE_QUERY).matches;
const onPhoneChange = (notify: () => void) => {
  const phone = window.matchMedia(PHONE_QUERY);
  phone.addEventListener("change", notify);
  return () => phone.removeEventListener("change", notify);
};

const SCROLL_KEYS = ["PageDown", "PageUp", "End", "Home", "ArrowDown", "ArrowUp", " "];

const PAGES_WITHOUT_FLOCI = [HOME_PATH, SETTINGS_PATH];

const initialNavigationOpen = () => {
  const saved = readStorage(SIDEBAR_STORAGE_KEY);
  return saved === null
    ? window.innerWidth > SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX
    : saved === SIDEBAR_OPEN_VALUE;
};

// Only first loads and writes; background refetches (auto refresh, Floci checks) don't count
function LoadingBar() {
  const pageLoading = useNavigation().state !== "idle";
  const dataLoading =
    useIsFetching({ predicate: (query) => query.state.status === "pending" }) + useIsMutating() > 0;
  const loading = pageLoading || dataLoading;
  return <div className='console-loading-bar' data-active={loading || undefined} aria-hidden />;
}

const defaultPanelSize = () =>
  window.innerWidth <= PHONE_MAX_WIDTH_PX
    ? Math.round(window.innerHeight * SPLIT_PANEL_PHONE_HEIGHT_RATIO)
    : SPLIT_PANEL_SIDE_WIDTH_PX;

export function Layout({ children }: { children?: ReactNode }) {
  const follow = useFollow();
  const navigation = useSideNavigation();
  const { pathname, search } = useLocation();
  const mainContent = useRef<HTMLDivElement>(null);
  const phone = useSyncExternalStore(onPhoneChange, isPhone);

  const [navigationOpen, setNavigationOpen] = useState(initialNavigationOpen);

  useEffect(() => {
    if (window.innerWidth <= PHONE_MAX_WIDTH_PX) setNavigationOpen(false);
  }, [pathname]);

  useEffect(() => {
    const narrow = window.matchMedia(`(max-width: ${SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX}px)`);
    const closeWhenNarrow = (event: MediaQueryListEvent) => {
      if (event.matches) setNavigationOpen(false);
    };

    narrow.addEventListener("change", closeWhenNarrow);
    return () => narrow.removeEventListener("change", closeWhenNarrow);
  }, []);

  // With nothing focused, the browser scrolls the page and not the content under the top bar
  useEffect(() => {
    const focusContent = ({ key }: KeyboardEvent) => {
      if (SCROLL_KEYS.includes(key) && document.activeElement === document.body)
        mainContent.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", focusContent);
    return () => document.removeEventListener("keydown", focusContent);
  }, []);

  const floci = useFlociStatus();
  useRefetchFailedWhenFlociReturns(floci.state);
  const [colorPreference, setColorPreference] = useColorPreference();
  const configQuery = useConfig();
  const config = configQuery.data;
  const breadcrumbs = useBreadcrumbItems();
  const chosenRegion = useChosenRegion();
  useRecordRecentPage(pathname, search, breadcrumbs, chosenRegion ?? config?.region);

  useEffect(() => {
    document.title = pageTitle(breadcrumbs);
  }, [breadcrumbs]);

  const messages = useNotifications();
  const fullWidth = useFullWidthContent();
  const panel = useSplitPanelContent();
  const Help = useHelpPanelContent();
  const [helpOpenOn, setHelpOpenOn] = useState<string | null>(null);
  if (helpOpenOn !== null && helpOpenOn !== pathname) setHelpOpenOn(null);
  const [panelSize, setPanelSize] = useState(defaultPanelSize);

  const [panelPreferences, setPanelPreferences] = useState<AppLayoutProps.SplitPanelPreferences>({
    position: "side",
  });

  const down = floci.state === "down";
  const serverRegion = config ? config.region : LOADING_PLACEHOLDER;
  const switchRegion = useSwitchRegion(serverRegion);
  const region = config ? (chosenRegion ?? config.region) : LOADING_PLACEHOLDER;

  const identity: TopNavigationProps.Identity = {
    href: HOME_PATH,
    title: APP_NAME,
    // On narrow screens Cloudscape hides the title, so the logo alt names the link
    logo: { src: LOGO_PATH, alt: APP_NAME },
    onFollow: (event) => follow(event, HOME_PATH),
  };

  const utilities: TopNavigationProps.Utility[] = [
    {
      type: "button",
      text: floci.version ? `Floci ${floci.version} · Running` : FLOCI_STATUS[floci.state].text,
      iconName: FLOCI_STATUS[floci.state].icon,
      href: HOME_PATH,
      onFollow: follow,
    },
    {
      type: "menu-dropdown",
      text: region,
      title: REGION_TITLE,
      ariaLabel: `${REGION_TITLE}: ${region}`,
      iconName: "globe",
      disableUtilityCollapse: false,
      items: [
        {
          id: REGION_RESET_ID,
          text: `Reset to AWS_REGION (${serverRegion})`,
          disabled: region === serverRegion,
        },
        {
          id: REGION_LIST_ID,
          text: REGION_TITLE,
          items: REGIONS.map((id) => ({
            id,
            text: id,
            iconName: id === region ? "check" : undefined,
          })),
        },
        { id: REGION_HELP_ID, text: REGION_HELP_TEXT, href: REGION_HELP_URL, external: true },
      ],
      onItemClick: ({ detail }) => {
        if (detail.id === REGION_RESET_ID) switchRegion(null);
        else if (detail.id !== REGION_HELP_ID) switchRegion(detail.id);
      },
    },
    {
      type: "menu-dropdown",
      text: COLOR_PREFERENCES[colorPreference],
      title: COLOR_MODE_TITLE,
      ariaLabel: `${COLOR_MODE_TITLE}: ${COLOR_PREFERENCES[colorPreference]}`,
      iconName: "light-dark",
      items: COLOR_PREFERENCE_IDS.map((id) => ({
        id,
        text: COLOR_PREFERENCES[id],
        iconName: id === colorPreference ? "check" : undefined,
      })),
      onItemClick: ({ detail }) => {
        if (isColorPreference(detail.id)) setColorPreference(detail.id);
      },
    },
    {
      type: "button",
      title: SETTINGS_TITLE,
      ariaLabel: SETTINGS_TITLE,
      iconName: "settings",
      href: SETTINGS_PATH,
      onFollow: follow,
    },
  ];

  const sideNavigation = (
    <SideNavigation
      items={navigation.items}
      activeHref={navigation.activeHref}
      onChange={navigation.onChange}
      onFollow={(event) => {
        follow(event);
        if (window.innerWidth <= PHONE_MAX_WIDTH_PX) setNavigationOpen(false);
      }}
    />
  );

  const breadcrumbGroup = breadcrumbs.length > 0 && (
    <BreadcrumbGroup
      items={[{ text: APP_NAME, href: HOME_PATH }, ...breadcrumbs]}
      onFollow={follow}
    />
  );

  const notifications = messages.length > 0 && <Flashbar items={messages} stackItems />;

  const splitPanel = panel && (
    <SplitPanel header={panel.header} headerDescription={panel.description}>
      {panel.body}
    </SplitPanel>
  );

  // Hide the page instead of unmounting it so an in-progress form survives
  const serverDown = configQuery.isError || floci.serverDown;

  const unavailable = serverDown ? (
    <ServerDown
      checking={configQuery.isFetching || floci.checking}
      onCheck={() => {
        configQuery.refetch();
        floci.refresh();
      }}
    />
  ) : down && !PAGES_WITHOUT_FLOCI.includes(pathname) ? (
    <FlociDown endpoint={floci.endpoint} checking={floci.checking} onCheck={floci.refresh} />
  ) : null;

  const page = config && (
    <div key={region} hidden={Boolean(unavailable)}>
      {children ?? <Outlet />}
    </div>
  );

  const content = (
    <div id={MAIN_CONTENT_ID} ref={mainContent} tabIndex={-1} className='console-focus-target'>
      {unavailable}
      {page || (!unavailable && <PageSpinner logo />)}
    </div>
  );

  return (
    <div className='local-console'>
      <div className='console-skip-link' style={skipLinkStyle}>
        <Link
          color='inverted'
          href={`#${MAIN_CONTENT_ID}`}
          onFollow={(event) => {
            event.preventDefault();
            mainContent.current?.focus();
          }}
        >
          {SKIP_LINK_TEXT}
        </Link>
      </div>
      <div id={TOP_NAVIGATION_ID} style={topNavigationStyle}>
        <TopNavigation identity={identity} search={<ServiceSearch />} utilities={utilities} />
        {region !== serverRegion && (
          <div className='console-region-banner'>
            <Box variant='small' color='inherit'>
              Browsing {region}. Your app and the MCP server use {serverRegion}.{" "}
              <Link
                variant='primary'
                color='inverted'
                fontSize='inherit'
                onFollow={() => switchRegion(null)}
              >
                {REGION_SWITCH_BACK_TEXT} {serverRegion}
              </Link>
            </Box>
          </div>
        )}
        <LoadingBar />
      </div>
      <AppLayout
        headerSelector={`#${TOP_NAVIGATION_ID}`}
        // The content scrolls under the top bar, so the bar keeps the full width. Phones scroll the page,
        // which hides the browser's own bar
        disableBodyScroll={!phone}
        tools={Help && <Help />}
        toolsHide={!Help}
        toolsOpen={helpOpenOn === pathname}
        onToolsChange={({ detail }) => setHelpOpenOn(detail.open ? pathname : null)}
        navigation={sideNavigation}
        navigationOpen={navigationOpen}
        onNavigationChange={({ detail }) => {
          // Cloudscape also reports its own close on narrow screens, which must not stick on desktop
          if (window.innerWidth > SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX) {
            writeStorage(SIDEBAR_STORAGE_KEY, String(detail.open));
          }
          setNavigationOpen(detail.open);
        }}
        breadcrumbs={breadcrumbGroup}
        notifications={notifications}
        stickyNotifications
        content={content}
        maxContentWidth={fullWidth ? Number.MAX_VALUE : undefined}
        splitPanel={splitPanel}
        splitPanelOpen={Boolean(panel)}
        onSplitPanelToggle={({ detail }) => !detail.open && panel?.onClose()}
        splitPanelSize={panelSize}
        onSplitPanelResize={({ detail }) => setPanelSize(detail.size)}
        splitPanelPreferences={panelPreferences}
        onSplitPanelPreferencesChange={({ detail }) => setPanelPreferences(detail)}
      />
    </div>
  );
}
