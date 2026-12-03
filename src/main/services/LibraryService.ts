import { constants, copyFileSync, existsSync, mkdirSync, statSync } from "fs";
import { dirname, extname, join, parse, resolve } from "path";
import { Track, TrackLibraryStatus } from "../../shared/types";
import {
  buildTargetFilePath,
  formatTrackArtists,
  sanitizeFilename,
} from "../utils/filePaths";
import log from "../utils/logger";
import { isPathWithinDirectory } from "../utils/security";

export type { TrackLibraryStatus };

const SUPPORTED_LIBRARY_EXTENSIONS = ["flac", "mp3", "wav", "aiff"] as const;

export class LibraryService {
  private readonly playlistFiles: Map<string, string[]>;
  private readonly owners = new Map<string, string>();

  constructor(
    files: Record<string, string[]> = {},
    private readonly saveFiles?: (files: Record<string, string[]>) => void,
  ) {
    this.playlistFiles = new Map(Object.entries(files));
    for (const [id, paths] of this.playlistFiles) {
      for (const path of paths) this.owners.set(path, id);
    }
  }

  private recordPlaylistFile(track: Track, path: string): void {
    if (this.owners.get(path) === track.id) return;
    const previousId = this.owners.get(path);
    if (previousId !== undefined) {
      const previousPaths = this.playlistFiles.get(previousId) || [];
      this.playlistFiles.set(
        previousId,
        previousPaths.filter((p) => p !== path),
      );
    }
    this.owners.set(path, track.id);
    this.playlistFiles.set(track.id, [
      path,
      ...(this.playlistFiles.get(track.id) || []),
    ]);
    this.saveFiles?.(Object.fromEntries(this.playlistFiles));
  }

  copyTrackToPlaylist(
    sourcePath: string,
    track: Track,
    downloadDir: string,
    playlistName: string,
  ): string {
    const target = buildTargetFilePath({
      downloadDir,
      playlistName,
      track,
      extension: extname(sourcePath),
    });
    if (!isPathWithinDirectory(target, downloadDir)) {
      throw new Error(
        "Playlist destination is outside the downloads directory",
      );
    }
    if (resolve(sourcePath) === resolve(target)) {
      this.recordPlaylistFile(track, target);
      return target;
    }

    mkdirSync(dirname(target), { recursive: true });
    const { dir, name, ext } = parse(target);
    for (let number = 1; ; number++) {
      const path =
        number === 1 ? target : join(dir, `${name} (${number})${ext}`);
      try {
        copyFileSync(
          sourcePath,
          path,
          constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE,
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        continue;
      }
      this.recordPlaylistFile(track, path);
      return path;
    }
  }

  ensurePlaylistCopy(
    track: Track,
    sourcePath: string,
    downloadDir: string,
    playlistName: string,
  ): string {
    const existing = this.findPlaylistFile(track, downloadDir, playlistName);
    if (existing) {
      this.recordPlaylistFile(track, existing);
      return existing;
    }
    return this.copyTrackToPlaylist(
      sourcePath,
      track,
      downloadDir,
      playlistName,
    );
  }

  private isTrackFile(
    path: string,
    track: Track,
    downloadDir: string,
  ): boolean {
    const owner = this.owners.get(path);
    return (
      (owner === undefined || owner === track.id) &&
      statSync(path, { throwIfNoEntry: false })?.isFile() === true &&
      isPathWithinDirectory(path, downloadDir)
    );
  }

  private findPlaylistFile(
    track: Track,
    downloadDir: string,
    playlistName: string,
  ): string | null {
    const directory = join(downloadDir, sanitizeFilename(playlistName));
    const files = this.playlistFiles.get(track.id) || [];
    const preferred = files.find(
      (path) =>
        dirname(path) === directory &&
        this.isTrackFile(path, track, downloadDir),
    );
    if (preferred) return preferred;
    for (const extension of SUPPORTED_LIBRARY_EXTENSIONS) {
      const path = buildTargetFilePath({
        track,
        downloadDir,
        playlistName,
        extension,
      });
      if (this.isTrackFile(path, track, downloadDir)) return path;
    }
    return null;
  }

  /**
   * Scans the configured download directory to see if an audio file matching
   * the given track already exists on disk (checking FLAC, MP3, WAV, AIFF and organized subdirectories).
   */
  findTrackInLibrary(
    track: Track,
    downloadDir: string,
    playlistName?: string,
  ): string | null {
    if (!downloadDir || !existsSync(downloadDir)) {
      return null;
    }

    if (playlistName) {
      const preferred = this.findPlaylistFile(track, downloadDir, playlistName);
      if (preferred) return preferred;
    }
    const files = this.playlistFiles.get(track.id) || [];
    const registered = files.find((path) =>
      this.isTrackFile(path, track, downloadDir),
    );
    if (registered) return registered;

    const sanitizedArtist = sanitizeFilename(formatTrackArtists(track));
    const sanitizedTitle = sanitizeFilename(track.name || "Unknown Track");
    const albumName = track.album?.name?.trim();
    const hasValidAlbum =
      albumName &&
      albumName.toLowerCase() !== "unknown" &&
      albumName.length > 0;

    for (const ext of SUPPORTED_LIBRARY_EXTENSIONS) {
      // 1. Standard buildTargetFilePath with album and track number if applicable
      const targetPath = buildTargetFilePath({
        downloadDir,
        track,
        extension: ext,
        trackNumber: track.track_number,
        year: track.year,
      });

      if (this.isTrackFile(targetPath, track, downloadDir)) {
        return targetPath;
      }

      // 2. Check without track number in album folder if album is present
      if (hasValidAlbum) {
        const sanitizedAlbum = sanitizeFilename(albumName);
        const noTrackNumPath = join(
          downloadDir,
          sanitizedArtist,
          sanitizedAlbum,
          `${sanitizedTitle}.${ext}`,
        );
        if (this.isTrackFile(noTrackNumPath, track, downloadDir)) {
          return noTrackNumPath;
        }
      }

      // 3. Check directly in artist folder: <DownloadDir>/<Artist>/<Artist> - <Title>.<ext>
      const artistFolderTitle = join(
        downloadDir,
        sanitizedArtist,
        `${sanitizedArtist} - ${sanitizedTitle}.${ext}`,
      );
      if (this.isTrackFile(artistFolderTitle, track, downloadDir)) {
        return artistFolderTitle;
      }

      // 4. Check flat file: <DownloadDir>/<Artist> - <Title>.<ext>
      const flatPath = join(
        downloadDir,
        `${sanitizedArtist} - ${sanitizedTitle}.${ext}`,
      );
      if (this.isTrackFile(flatPath, track, downloadDir)) {
        return flatPath;
      }
    }

    return null;
  }

  /**
   * Checks whether a single track exists in the library.
   */
  isTrackInLibrary(
    track: Track,
    downloadDir: string,
    playlistName?: string,
  ): TrackLibraryStatus {
    try {
      const filePath = this.findTrackInLibrary(
        track,
        downloadDir,
        playlistName,
      );
      if (filePath) {
        return { inLibrary: true, filePath };
      }
    } catch (err) {
      log.warn(`[LibraryService] Error checking track ${track.id}:`, err);
    }
    return { inLibrary: false };
  }

  /**
   * Batch checks a list of tracks against the user's download directory.
   */
  checkTracks(
    tracks: Track[],
    downloadDir: string,
    playlistName?: string,
  ): Record<string, TrackLibraryStatus> {
    const results: Record<string, TrackLibraryStatus> = {};
    for (const track of tracks) {
      results[track.id] = this.isTrackInLibrary(
        track,
        downloadDir,
        playlistName,
      );
    }
    return results;
  }
}
