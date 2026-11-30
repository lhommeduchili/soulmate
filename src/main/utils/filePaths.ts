import { existsSync } from "fs";
import { join } from "path";
import { shell } from "electron";
import { Track } from "../../shared/types";
import { isTestEnvironment } from "../config/env";
import log from "./logger";

const RESERVED_WINDOWS_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;

/**
 * Formats a track's artist array into a display/filesystem string.
 */
export function formatTrackArtists(
  track: Pick<Track, "artists">,
  fallback: string = "Unknown Artist",
): string {
  return track.artists && track.artists.length > 0
    ? track.artists.map((artist) => artist.name).join(", ")
    : fallback;
}

/**
 * Sanitizes a path segment (artist, album, filename) by eliminating filesystem-forbidden
 * characters (`/`, `\`, `:`, `*`, `?`, `"`, `<`, `>`, `|`) and control characters,
 * while preserving international and Unicode characters across macOS, Windows, and Linux.
 */
export function sanitizeFilename(name: string): string {
  if (!name || typeof name !== "string") return "Unknown";

  let sanitized = name
    .replace(/[/\\]/g, "-") // Convert slashes to dashes
    .replace(/:/g, " - ") // Convert colons to spaced dashes
    .replace(/[*?"<>|]/g, "") // Strip wildcards, quotes, pipes, angles
    .replace(/[\x00-\x1f\x7f-\x9f]/g, "") // Strip control characters
    .replace(/\s+/g, " ") // Normalize multiple spaces
    .replace(/-{2,}/g, "-") // Collapse consecutive dashes
    .trim();

  // Remove leading and trailing dashes, dots, and spaces
  sanitized = sanitized.replace(/^[-_\s.]+|[-_\s.]+$/g, "").trim();

  if (!sanitized) return "Unknown";

  // Neutralize Windows reserved device names (e.g. CON, AUX, NUL)
  const reservedMatch = sanitized.match(RESERVED_WINDOWS_NAMES);
  if (reservedMatch) {
    const baseName = reservedMatch[1];
    const ext = reservedMatch[2] || "";
    sanitized = `_${baseName.toUpperCase()}_${ext}`;
  }

  return sanitized;
}

/**
 * Builds standard DJ directory and file path hierarchy:
 * If album is specified and not "Unknown":
 *   <DownloadDir>/<Artist>/<Album>/<TrackNumber> - <Title>.<ext>
 * Otherwise:
 *   <DownloadDir>/<Artist>/<Artist> - <Title>.<ext>
 */
export function buildTargetFilePath(options: {
  downloadDir: string;
  track: Track;
  extension: string;
  trackNumber?: number | string;
  year?: number | string;
}): string {
  const { downloadDir, track } = options;
  const ext = options.extension.replace(/^\./, "").toLowerCase();

  const primaryArtist = formatTrackArtists(track);
  const sanitizedArtist = sanitizeFilename(primaryArtist);
  const sanitizedTitle = sanitizeFilename(track.name || "Unknown Track");
  const albumName = track.album?.name?.trim();
  const hasValidAlbum =
    albumName && albumName.toLowerCase() !== "unknown" && albumName.length > 0;

  const trackNum = options.trackNumber ?? track.track_number;
  const trackNumPrefix =
    trackNum !== undefined && trackNum !== null && trackNum !== ""
      ? `${String(trackNum).padStart(2, "0")} - `
      : "";

  if (hasValidAlbum) {
    const sanitizedAlbum = sanitizeFilename(albumName);
    const fileName = `${trackNumPrefix}${sanitizedTitle}.${ext}`;
    return join(downloadDir, sanitizedArtist, sanitizedAlbum, fileName);
  }

  const fileName = `${sanitizedArtist} - ${sanitizedTitle}.${ext}`;
  return join(downloadDir, sanitizedArtist, fileName);
}

/**
 * Reveals an exported file in the host OS file manager unless running in automated tests.
 */
export function revealFileInFolderIfAllowed(
  filePath: string,
  scope: string,
): void {
  if (isTestEnvironment()) return;
  try {
    if (existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  } catch (err) {
    log.warn(`[${scope}] Failed to reveal file in folder: ${filePath}`, err);
  }
}
