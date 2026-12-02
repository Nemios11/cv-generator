import { unzipSync } from "fflate";

/*
 * Reads the ZIP of LinkedIn's "Get a copy of your data" export in the browser
 * (ADR 0010). Only the CSV files listed in FILES are decompressed: messages,
 * connections and everything else in the archive are never read, and nothing
 * leaves the device.
 */

/** The CSV files the import uses, by lower-case file name. */
export const FILES = [
  "profile.csv",
  "positions.csv",
  "education.csv",
  "skills.csv",
  "certifications.csv",
  "languages.csv",
  "projects.csv",
  "email addresses.csv",
] as const;

export type CsvName = (typeof FILES)[number];

/** A complete export with messages can be large; the import needs far less. */
export const MAX_ARCHIVE_BYTES = 500 * 1024 * 1024;
/** Per CSV, as declared by the archive: protects against "zip bombs". */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export type ArchiveErrorCode = "tooLarge" | "notZip" | "notLinkedIn" | "fileTooLarge";

export class ArchiveError extends Error {
  readonly code: ArchiveErrorCode;
  constructor(code: ArchiveErrorCode) {
    super(code);
    this.code = code;
  }
}

const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1).toLowerCase();
const wanted = (name: string): name is CsvName => (FILES as readonly string[]).includes(name);

/** The text of the CSV files of the export, by lower-case file name. */
export async function readArchive(file: Blob): Promise<Partial<Record<CsvName, string>>> {
  if (file.size > MAX_ARCHIVE_BYTES) throw new ArchiveError("tooLarge");
  const bytes = new Uint8Array(await file.arrayBuffer());

  let tooLarge = false;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (entry) => {
        if (!wanted(baseName(entry.name))) return false;
        if (entry.originalSize > MAX_FILE_BYTES) {
          tooLarge = true;
          return false;
        }
        return true;
      },
    });
  } catch {
    throw new ArchiveError("notZip");
  }
  if (tooLarge) throw new ArchiveError("fileTooLarge");

  const decoder = new TextDecoder("utf-8");
  const result: Partial<Record<CsvName, string>> = {};
  for (const [path, content] of Object.entries(entries)) {
    const name = baseName(path);
    // The declared size is checked above; the real one too, in case it lied.
    if (content.length > MAX_FILE_BYTES) throw new ArchiveError("fileTooLarge");
    if (wanted(name) && result[name] === undefined) {
      result[name] = decoder.decode(content).replace(/^﻿/, "");
    }
  }
  if (Object.keys(result).length === 0) throw new ArchiveError("notLinkedIn");
  return result;
}
