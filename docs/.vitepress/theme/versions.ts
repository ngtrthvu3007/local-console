export const LATEST_BASE = "/local-console/";

// Project news is the same for every version, so old docs open the latest page
export const isLatestOnly = (page: string) => /^(announcements|roadmap)\b/.test(page);
