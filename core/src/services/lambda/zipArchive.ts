import { strToU8, unzipSync, zipSync } from "fflate";
import { strictUtf8 } from "#shared/utils/encoding.ts";

type PackageFiles = Record<string, Uint8Array>;
export type CodeEdits = Record<string, string>;

const DIRECTORY_SUFFIX = "/";
const NULL_CHARACTER = "\0";

export const unzipPackage = (bytes: Uint8Array): PackageFiles =>
  unzipSync(bytes, { filter: (file) => !file.name.endsWith(DIRECTORY_SUFFIX) });

function decodeText(bytes: Uint8Array): string | undefined {
  const text = strictUtf8(bytes);
  return text?.includes(NULL_CHARACTER) ? undefined : text;
}

export const textFilesOf = (files: PackageFiles): Record<string, string> =>
  Object.fromEntries(
    Object.entries(files).flatMap(([path, bytes]) => {
      const text = decodeText(bytes);
      return text === undefined ? [] : [[path, text]];
    }),
  );

export function zipPackage(files: PackageFiles, edits: CodeEdits): Uint8Array {
  const editedFiles = Object.fromEntries(
    Object.entries(edits).map(([path, text]) => [path, strToU8(text)]),
  );

  return zipSync({ ...files, ...editedFiles });
}
