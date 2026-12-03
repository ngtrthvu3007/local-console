export interface PickedFile {
  file: File;
  path: string;
}

const FOLDER_SEPARATOR = "/";

const readFile = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject));

const readDirectoryBatch = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));

// readEntries returns batches; read until empty
async function readAllEntries(reader: FileSystemDirectoryReader) {
  const entries: FileSystemEntry[] = [];

  for (
    let batch = await readDirectoryBatch(reader);
    batch.length;
    batch = await readDirectoryBatch(reader)
  )
    entries.push(...batch);

  return entries;
}

// dataTransfer.files excludes files inside dropped folders, so walk them
export async function filesFromDrop(dataTransfer: DataTransfer): Promise<PickedFile[]> {
  const roots = [...dataTransfer.items]
    .map((item) => item.webkitGetAsEntry())
    .filter((entry): entry is FileSystemEntry => entry !== null);
  const picked: PickedFile[] = [];

  async function walk(entry: FileSystemEntry, parentPath: string): Promise<void> {
    if (entry.isFile) {
      const file = await readFile(entry as FileSystemFileEntry);
      picked.push({ file, path: parentPath + file.name });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const childPath = parentPath + entry.name + FOLDER_SEPARATOR;
    for (const child of await readAllEntries(reader)) await walk(child, childPath);
  }

  for (const root of roots) await walk(root, "");
  return picked;
}

export const filesFromInput = (files: FileList | null): PickedFile[] =>
  [...(files ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));

export const filesFromList = (files: File[]): PickedFile[] =>
  files.map((file) => ({ file, path: file.name }));
