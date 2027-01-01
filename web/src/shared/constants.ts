import type { GridProps } from "@cloudscape-design/components/grid";
import { MILLISECONDS_PER_SECOND } from "@localconsole/core/shared";
import { docsUrl } from "./docsUrl.ts";

export const APP_NAME = "Local Console";
export const LOGO_PATH = "/mark.svg";
export const HOME_PATH = "/";
export const SETTINGS_PATH = "/settings";
export const MAIN_CONTENT_ID = "main-content";
export const SKIP_LINK_TEXT = "Skip to main content";

export const DOCS_URL = docsUrl(import.meta.env.VITE_CONSOLE_VERSION);
export const TERRAFORM_GUIDE_URL = `${DOCS_URL}/guide/terraform`;
export const TERRAFORM_DOCS_URL = `${TERRAFORM_GUIDE_URL}#keep-the-state-in-s3`;
export const SERVICE_DOCS_URL = `${DOCS_URL}/services`;
export const GETTING_STARTED_URL = `${DOCS_URL}/guide/getting-started`;
export const UPGRADING_FLOCI_URL = `${DOCS_URL}/guide/upgrading-floci`;
export const REGION_HELP_URL = `${DOCS_URL}/guide/troubleshooting#lists-are-empty-but-my-app-created-resources`;
export const REGION_HELP_TEXT =
  "Only this browser switches. Your app and the MCP server use AWS_REGION";
export const AI_GUIDE_URL = `${DOCS_URL}/guide/ai`;
export const COMPOSE_SETUP_GUIDE_URL = `${AI_GUIDE_URL}#add-it-to-your-compose-file`;
export const CHECK_DATA_GUIDE_URL = `${AI_GUIDE_URL}#turn-it-on`;
export const AI_SERVICE_ID = "ai";
export const BEDROCK_SERVICE_ID = "bedrock";
export const AI_OVERVIEW_PATH = `/${AI_SERVICE_ID}`;
export const BEDROCK_PATH = `/${BEDROCK_SERVICE_ID}`;
export const PAGES_WITHOUT_FLOCI = [HOME_PATH, SETTINGS_PATH, AI_OVERVIEW_PATH, BEDROCK_PATH];
export const AI_START_COMMAND = "docker compose --profile ai up -d";
export const AI_PROFILE_ENV_LINE = "COMPOSE_PROFILES=ai";
export const HOST_ENV_LINE = "AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://localhost:3702";
export const COMPOSE_ENV_LINE = "AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702";
export const LAMBDA_ENV_LINE = `AI_LAMBDA_DOCKER_FLAGS=--env ${COMPOSE_ENV_LINE}`;
export const LOCAL_ANSWER_START = "Local Console stub response";
export const FLOCI_ANSWER_START = "Floci stub response";
export const NOT_FOUND_SUFFIX = " (not found)";
export const CONFIG_QUERY_KEY = ["config"];

export const FLOCI_RESTART_COMMAND = "docker compose restart floci";
export const FLOCI_VERSION_ENV = "FLOCI_VERSION";
export const FLOCI_APPLY_VERSION_COMMAND = "docker compose up -d floci";
export const DEV_SERVER_START_COMMAND = "npm run dev:server";

export const CONSOLE_IMAGE = "ghcr.io/ngtrthvu3007/local-console";
export const OLDER_FLOCI_IMAGE_TAG = "1.0";

export const PREVIEW_MAX_HEIGHT = "70vh";
export const PREVIEW_FRAME_STYLE = { maxHeight: PREVIEW_MAX_HEIGHT, overflow: "auto" } as const;

// Search box beside one other control: wide enough for the placeholder, stacked on phones
export const FILTER_GRID: GridProps.ElementDefinition[] = [
  { colspan: { default: 12, xs: 8 } },
  { colspan: { default: 12, xs: 4 } },
];

// The result is wide enough for a 600 px email beside the form, stacked on narrow screens
export const FORM_AND_RESULT_GRID: GridProps.ElementDefinition[] = [
  { colspan: { default: 12, s: 4 } },
  { colspan: { default: 12, s: 8 } },
];

export const TABLE_PAGE_SIZE = 25;
export const TABLE_PAGE_SIZE_OPTIONS = [TABLE_PAGE_SIZE, 50, 100, 200, 500];
export const NAME_TAKEN_ERROR = "taken";

export const HEALTH_REFRESH_INTERVAL_MS = 10 * MILLISECONDS_PER_SECOND;
export const AI_STATUS_TIMEOUT_MS = 3 * MILLISECONDS_PER_SECOND;
export const SUCCESS_MESSAGE_LIFETIME_MS = 5 * MILLISECONDS_PER_SECOND;
export const QUERY_RETRY_COUNT = 1;

export const COPY_COMMAND_LABEL = "Copy command";
export const COPY_TEXTS = {
  copy: "Copy",
  copied: "Copied",
  failed: "Couldn't copy",
  code: "Copy code",
} as const;

export const COMPACT_WIDTH_PX = 900;
// Cloudscape's phone breakpoint: below it the split panel always docks at the bottom. CSS hardcodes it in @media
export const PHONE_MAX_WIDTH_PX = 688;
export const SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX = 1100;
export const SPLIT_PANEL_SIDE_WIDTH_PX = 480;
export const SPLIT_PANEL_PHONE_HEIGHT_RATIO = 2 / 3;
// Icon tile size lives in --service-icon-size (Layout.css)
export const SERVICE_GLYPH_SIZE_PX = 16;

export const SERVICE_CATEGORY_COLORS = {
  compute: "#ED7100",
  storage: "#3F8624",
  database: "#2E27AD",
  networking: "#8C4FFF",
  integration: "#E7157B",
  security: "#DD344C",
  business: "#DD344C",
  management: "#C925D1",
  ai: "#01A88D",
} as const;

export type ServiceCategory = keyof typeof SERVICE_CATEGORY_COLORS;

// Key order is the sidebar order
export const SERVICE_GROUPS = {
  compute: { label: "Compute" },
  storage: { label: "Storage & databases" },
  networking: { label: "Networking & content delivery" },
  messaging: { label: "Messaging & integration" },
  security: { label: "Security & identity" },
  management: { label: "Management" },
  ai: { label: "AI" },
} as const;

export type ServiceGroup = keyof typeof SERVICE_GROUPS;

export const DELETE_PREVIEW_COUNT = 8;

// Same phone breakpoint as Cloudscape; +1 because ResizeObserver compares with <
export const ITEM_LIST_WIDTH_PX = PHONE_MAX_WIDTH_PX + 1;
export const LOADING_PLACEHOLDER = "…";
export const SEARCH_SHORTCUT_KEY = "/";

export const SHORT_EDITOR_HEIGHT_PX = 200;
export const COMPACT_EDITOR_HEIGHT_PX = 120;
