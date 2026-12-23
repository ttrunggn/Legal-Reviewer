// Versions of one document. The app never edits a fund's file: when a fund says something is
// resolved, the file already reviewed still holds the problem until the fund sends a corrected one.
import { fundKeyOf } from "../parse/fund";
import type { CorrectedFile, Review } from "../types";

const baseName = (fileName: string) => fileName.toLowerCase().replace(/\.(docx|pdf|txt|md)$/, "");

// "kestrel-bay-subscription-booklet-v2.docx" and "...booklet.pdf" are the same document.
export const familyOf = (fileName: string) =>
  baseName(fileName)
    .replace(/[\s_-]*(v\d+|rev(ision)?\s*\d*|revised|final|draft|clean|redline)$/g, "")
    .replace(/[\s_]+/g, "-");

const extension = (fileName: string) => fileName.toLowerCase().split(".").pop();
const textOf = (r: Review) => r.result.doc.paragraphs.map((p) => p.text).join("\n");

// A later review of the same fund's document whose content is not just the same file again. A Word
// and a PDF copy never read exactly alike, so across formats only the file name can tell.
const isNewerVersion = (later: Review, r: Review) =>
  later.id !== r.id &&
  later.createdAt > r.createdAt &&
  fundKeyOf(later.result.doc) === fundKeyOf(r.result.doc) &&
  familyOf(later.fileName) === familyOf(r.fileName) &&
  (baseName(later.fileName) !== baseName(r.fileName) ||
    (extension(later.fileName) === extension(r.fileName) && textOf(later) !== textOf(r)));

export function correctedFile(review: Review, all: Review[]): CorrectedFile {
  const corrected = Object.values(review.decisions).some((d) => d.status === "fund-resolved");
  if (!corrected) return "not-needed";
  return all.some((r) => isNewerVersion(r, review)) ? "received" : "waiting";
}
