const VERSION_PATTERN = /^\d+\.\d+\.\d+/;

export const BASE_FLOCI_VERSION = "2.6.0";
export const TESTED_FLOCI_VERSION = "2.7.0";

/** Leading `X.Y.Z` of a Floci version; an unreadable one counts as the tested version. */
export function flociVersionOf(version: string | undefined): string {
  return version?.match(VERSION_PATTERN)?.[0] ?? TESTED_FLOCI_VERSION;
}

function compareFlociVersions(version: string | undefined, than: string): number {
  return flociVersionOf(version).localeCompare(than, undefined, { numeric: true });
}

export function isOlderFlociVersion(version: string | undefined, than: string): boolean {
  return compareFlociVersions(version, than) < 0;
}

export function isNewerFlociVersion(version: string | undefined, than: string): boolean {
  return compareFlociVersions(version, than) > 0;
}

const NOTE_SUBJECT = "Floci";

/** A Floci limit worth telling users about; its `text` starts with "Floci". */
export interface FlociNote {
  text: string;
  fixedIn: string;
}

export function isFlociNoteShown(note: FlociNote, version: string | undefined): boolean {
  return isOlderFlociVersion(version, note.fixedIn);
}

/** For text that can't follow the running Floci, such as MCP tool descriptions. */
export function staticFlociNoteText(note: FlociNote): string {
  return note.text.replace(NOTE_SUBJECT, `${NOTE_SUBJECT} before ${note.fixedIn}`);
}
