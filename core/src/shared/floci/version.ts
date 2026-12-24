const VERSION_PATTERN = /^\d+\.\d+\.\d+/;

export const BASE_FLOCI_VERSION = "2.6.0";
export const TESTED_FLOCI_VERSION = "2.7.0";

// A build like `nightly-12072026` has no release number, so nothing says which fixes it has
const isUnnumberedBuild = (version: string | undefined) =>
  Boolean(version && !VERSION_PATTERN.test(version));

// Compares the leading `X.Y.Z`; a version without one compares as the tested version
function compareFlociVersions(version: string | undefined, than: string): number {
  const release = version?.match(VERSION_PATTERN)?.[0] ?? TESTED_FLOCI_VERSION;
  return release.localeCompare(than, undefined, { numeric: true });
}

export function isOlderFlociVersion(version: string | undefined, than: string): boolean {
  return compareFlociVersions(version, than) < 0;
}

export function isNewerFlociVersion(version: string | undefined, than: string): boolean {
  return isUnnumberedBuild(version) || compareFlociVersions(version, than) > 0;
}

export function flociVersionSupportText(version: string | undefined): string {
  const supported = `This console supports Floci ${BASE_FLOCI_VERSION} and newer, tested with ${TESTED_FLOCI_VERSION}.`;
  return version ? `${supported} You run ${version}.` : supported;
}

const NOTE_SUBJECT = "Floci";

// A Floci limit worth telling users about; its `text` starts with "Floci"
export interface FlociNote {
  text: string;
  fixedIn: string;
}

export function isFlociNoteShown(note: FlociNote, version: string | undefined): boolean {
  return isUnnumberedBuild(version) || isOlderFlociVersion(version, note.fixedIn);
}

// For text that can't follow the running Floci, such as MCP tool descriptions
export function staticFlociNoteText(note: FlociNote): string {
  return note.text.replace(NOTE_SUBJECT, `${NOTE_SUBJECT} before ${note.fixedIn}`);
}
