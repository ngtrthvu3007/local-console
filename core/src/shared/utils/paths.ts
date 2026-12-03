// The open tab lives in the URL (?tab=) so reloads / shared links keep it
export const TAB_PARAM = "tab";

export function withQuery(path: string, query: Record<string, string | undefined>) {
  const params = new URLSearchParams(
    Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return params.size ? `${path}?${params}` : path;
}

export const servicePath = (serviceId: string) => (pattern: string) => `/${serviceId}/${pattern}`;

export const withTab = (path: string, tab: string | undefined, defaultTab: string) =>
  withQuery(path, { [TAB_PARAM]: tab === defaultTab ? undefined : tab });

// react-router (encodePathParam) restores these characters after encodeURIComponent; match it so
// links built in core (MCP) equal the UI's generatePath links
const UNESCAPED_IN_PATH = /%(?:24|26|2B|2C|3A|3B|3D|40)/g;
const PATH_PARAM = /^:([\w-]+)$/;
const PATH_SEPARATOR = "/";

const encodePathParam = (value: string) =>
  encodeURIComponent(value).replace(UNESCAPED_IN_PATH, decodeURIComponent);

// Like react-router's generatePath, but only for ":param" segments (the only form console routes use)
export const fillPath = (pattern: string, params: Record<string, string>) =>
  pattern
    .split(PATH_SEPARATOR)
    .map((segment) => {
      const key = segment.match(PATH_PARAM)?.[1];
      return key === undefined ? segment : encodePathParam(params[key]);
    })
    .join(PATH_SEPARATOR);
