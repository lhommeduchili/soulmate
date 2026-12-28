import { Track, SlskdFile } from "../../shared/types";
import log from "../utils/logger";

import {
  createMetadataMatcher,
  metadataQueryCascade,
  normalizeMetadata,
} from "./MetadataMatcher";

export class MatchMaker {
  private formatPriority: string[];

  constructor(formatPriority: string[] = ["aiff", "wav", "flac", "mp3"]) {
    this.formatPriority = formatPriority;
  }

  public updateFormatPriority(formats: string[]): void {
    this.formatPriority = formats;
  }

  public buildQueryCascade(track: Track): string[] {
    return metadataQueryCascade(track);
  }

  /**
   * Finds the next best matching file, excluding peers that failed or stalled.
   */
  public findNextBestMatch(
    track: Track,
    searchResults: SlskdFile[],
    excludedUsernames: string[] = [],
  ): SlskdFile | null {
    const excludedSet = new Set(excludedUsernames.map((u) => u.toLowerCase()));
    const nonExcluded = searchResults.filter(
      (file) => !excludedSet.has(file.username.toLowerCase()),
    );
    return this.findBestMatch(track, nonExcluded);
  }

  public normalizeString(value: string): string {
    return normalizeMetadata(value);
  }

  public calculateRelevance(track: Track, file: SlskdFile): number {
    return createMetadataMatcher(track)(file.filename);
  }

  /** Manual source selection preserves all rows and tie order, only moving
   * stronger playlist metadata matches earlier in the existing list. */
  public rankSearchResults(track: Track, files: SlskdFile[]): SlskdFile[] {
    const score = createMetadataMatcher(track);
    return files
      .map((file, index) => ({ file, index, relevance: score(file.filename) }))
      .sort((a, b) => b.relevance - a.relevance || a.index - b.index)
      .map((item) => item.file);
  }

  public findBestMatch(
    track: Track,
    searchResults: SlskdFile[],
  ): SlskdFile | null {
    const MIN_RELEVANCE_SCORE = 150;

    const score = createMetadataMatcher(track);
    const relevantFiles = searchResults
      .map((file) => ({
        file,
        relevance: score(file.filename),
      }))
      .filter((item) => item.relevance >= MIN_RELEVANCE_SCORE)
      .filter((item) => {
        const file = item.file;
        const ext = file.filename.split(".").pop()?.toLowerCase() || "";

        if (["flac", "wav", "aiff"].includes(ext)) return true;
        if (ext === "mp3") {
          return file.bitRate >= 320;
        }
        return false;
      });

    if (relevantFiles.length === 0) {
      return null;
    }

    log.info(
      `[MatchMaker] ${relevantFiles.length}/${searchResults.length} files matched relevance criteria`,
    );

    relevantFiles.sort((a, b) => {
      if (a.relevance !== b.relevance) return b.relevance - a.relevance;

      const fileA = a.file;
      const fileB = b.file;

      const extA = fileA.filename.split(".").pop()?.toLowerCase() || "";
      const extB = fileB.filename.split(".").pop()?.toLowerCase() || "";
      const idxA = this.formatPriority.indexOf(extA);
      const idxB = this.formatPriority.indexOf(extB);

      if (idxA !== -1 && idxB !== -1 && idxA !== idxB) return idxA - idxB;
      if (idxA !== -1 && idxB === -1) return -1;
      if (idxA === -1 && idxB !== -1) return 1;

      if (fileA.slotsFree && !fileB.slotsFree) return -1;
      if (!fileA.slotsFree && fileB.slotsFree) return 1;

      if (fileA.bitRate !== fileB.bitRate) return fileB.bitRate - fileA.bitRate;

      if (fileA.queueLength !== fileB.queueLength)
        return fileA.queueLength - fileB.queueLength;

      return 0;
    });

    log.info(
      `[MatchMaker] Best match: ${relevantFiles[0].file.filename} (Score: ${relevantFiles[0].relevance})`,
    );

    return relevantFiles[0].file;
  }
}
