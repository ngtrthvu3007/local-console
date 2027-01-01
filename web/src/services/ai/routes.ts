import { AI_OVERVIEW_PATH } from "@shared/constants.ts";

export const AI_TITLE = "AI on your machine";

export const overviewCrumbs = [{ text: AI_TITLE, href: AI_OVERVIEW_PATH }];

export const CONNECT_SECTION = "connect";
export const NOT_SUPPORTED_SECTION = "not-supported";
export const sectionPath = (section: string) => `${AI_OVERVIEW_PATH}#${section}`;
