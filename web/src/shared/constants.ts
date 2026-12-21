import { MILLISECONDS_PER_SECOND } from "@localconsole/core/shared";

export const APP_NAME = "Local Console";
export const LOGO_PATH = "/mark.svg";
export const HOME_PATH = "/";
export const MAIN_CONTENT_ID = "main-content";
export const SKIP_LINK_TEXT = "Skip to main content";

export const DOCS_URL = "https://ngtrthvu3007.github.io/local-console";
export const TERRAFORM_GUIDE_URL = `${DOCS_URL}/guide/terraform`;
export const TERRAFORM_DOCS_URL = `${TERRAFORM_GUIDE_URL}#keep-the-state-in-s3`;
export const SERVICE_DOCS_URL = `${DOCS_URL}/services`;
export const GETTING_STARTED_URL = `${DOCS_URL}/guide/getting-started`;
export const UPGRADING_FLOCI_URL = `${DOCS_URL}/guide/upgrading-floci`;
export const REGION_HELP_URL = `${DOCS_URL}/guide/troubleshooting#lists-are-empty-but-my-app-created-resources`;
export const REGION_HELP_TEXT =
  "Only this browser switches. Your app and the MCP server use AWS_REGION";
export const CONFIG_QUERY_KEY = ["config"];

export const FLOCI_RESTART_COMMAND = "docker compose restart floci";
export const FLOCI_VERSION_ENV = "FLOCI_VERSION";
export const FLOCI_APPLY_VERSION_COMMAND = "docker compose up -d floci";
export const DEV_SERVER_START_COMMAND = "npm run dev:server";

export const CONSOLE_IMAGE = "ghcr.io/ngtrthvu3007/local-console";
export const OLDER_FLOCI_IMAGE_TAG = "1.0";

export const PREVIEW_MAX_HEIGHT = "70vh";
export const PREVIEW_FRAME_STYLE = { maxHeight: PREVIEW_MAX_HEIGHT, overflow: "auto" } as const;

export const TABLE_PAGE_SIZE = 50;
export const TABLE_PAGE_SIZE_OPTIONS = [TABLE_PAGE_SIZE, 100, 200, 500];
export const NAME_TAKEN_ERROR = "taken";

export const HEALTH_REFRESH_INTERVAL_MS = 10 * MILLISECONDS_PER_SECOND;
export const SUCCESS_MESSAGE_LIFETIME_MS = 5 * MILLISECONDS_PER_SECOND;
export const FLASHBAR_STACK_THRESHOLD = 3;
// Phone: each banner is ~60px tall, so stack from the 2nd one to keep content in view
export const PHONE_FLASHBAR_STACK_THRESHOLD = 1;
export const QUERY_RETRY_COUNT = 1;

export const COPY_TEXTS = {
  copy: "Copy",
  copied: "Copied",
  failed: "Couldn't copy",
} as const;

export const COMPACT_WIDTH_PX = 900;
// Cloudscape's phone breakpoint: below it the split panel always docks at the bottom. CSS hardcodes it in @media
export const PHONE_MAX_WIDTH_PX = 688;
export const SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX = 1100;
export const SPLIT_PANEL_SIDE_WIDTH_PX = 480;
export const SPLIT_PANEL_PHONE_HEIGHT_RATIO = 2 / 3;
// Icon tile size lives in --service-icon-size (Layout.css)
export const SERVICE_GLYPH_SIZE_PX = 16;

// Key order is the sidebar order
export const SERVICE_CATEGORIES = {
  compute: { label: "Compute", color: "#ED7100" },
  storage: { label: "Storage", color: "#3F8624" },
  database: { label: "Database", color: "#2E27AD" },
  networking: { label: "Networking & content delivery", color: "#8C4FFF" },
  integration: { label: "Application integration", color: "#E7157B" },
  security: { label: "Security, identity, & compliance", color: "#DD344C" },
  business: { label: "Business applications", color: "#DD344C" },
  management: { label: "Management & governance", color: "#C925D1" },
} as const;

export type ServiceCategory = keyof typeof SERVICE_CATEGORIES;

/** Key order is the sidebar order. */
export const SERVICE_GROUPS = {
  compute: { label: "Compute" },
  storage: { label: "Storage & databases" },
  networking: { label: "Networking & content delivery" },
  messaging: { label: "Messaging & integration" },
  security: { label: "Security & identity" },
  management: { label: "Management" },
} as const;

export type ServiceGroup = keyof typeof SERVICE_GROUPS;

export const DELETE_PREVIEW_COUNT = 8;

// Same phone breakpoint as Cloudscape; +1 because ResizeObserver compares with <
export const ITEM_LIST_WIDTH_PX = PHONE_MAX_WIDTH_PX + 1;
export const LOADING_PLACEHOLDER = "…";
export const SEARCH_SHORTCUT_KEY = "/";

export const SHORT_EDITOR_HEIGHT_PX = 200;
