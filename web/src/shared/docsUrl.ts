const LATEST_DOCS_URL = "https://ngtrthvu3007.github.io/local-console";
const RELEASE_PATTERN = /^(\d+\.\d+)\.\d+$/;

// Only releases have docs of their own, not dev builds or release candidates
export function docsUrl(consoleVersion: string | undefined): string {
  const minor = consoleVersion?.match(RELEASE_PATTERN)?.[1];
  return minor ? `${LATEST_DOCS_URL}/${minor}` : LATEST_DOCS_URL;
}
