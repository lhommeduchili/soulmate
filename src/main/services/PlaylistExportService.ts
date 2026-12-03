import { join, relative, sep } from "path";
import { mkdirSync, writeFileSync, existsSync } from "fs";
import { ExportPlaylistResult, Track } from "../../shared/types";
import {
  buildTargetFilePath,
  formatTrackArtists,
  revealFileInFolderIfAllowed,
  sanitizeFilename,
} from "../utils/filePaths";
import { LibraryService } from "./LibraryService";
import log from "../utils/logger";

export type { ExportPlaylistResult };

export interface GenerateM3u8Options {
  playlistName?: string;
  tracks: Track[];
  downloadDir: string;
  playlistDir: string;
}

export interface ExportPlaylistOptions {
  playlistName: string;
  tracks: Track[];
  downloadDir: string;
  reveal?: boolean;
}

export class PlaylistExportService {
  private libraryService: LibraryService;

  constructor(libraryService: LibraryService = new LibraryService()) {
    this.libraryService = libraryService;
  }

  /**
   * Generates extended UTF-8 .m3u8 content with:
   * #EXTM3U
   * #EXTINF:<durationSeconds>,<Artist> - <Title>
   * <Relative/Path/To/Audio/File>
   */
  generateM3u8Content(options: GenerateM3u8Options): string {
    const { tracks, downloadDir, playlistDir } = options;
    const lines: string[] = ["#EXTM3U"];

    for (const track of tracks) {
      const durationSec =
        track.duration_ms && track.duration_ms > 0
          ? Math.round(track.duration_ms / 1000)
          : -1;

      const artist = formatTrackArtists(track);
      const title = track.name || "Unknown Track";

      let audioPath: string | null = null;
      if (track.targetPath && existsSync(track.targetPath)) {
        audioPath = track.targetPath;
      } else if (track.filePath && existsSync(track.filePath)) {
        audioPath = track.filePath;
      } else {
        audioPath = this.libraryService.findTrackInLibrary(
          track,
          downloadDir,
          track.playlistFolder ?? options.playlistName,
        );
      }

      if (!audioPath) {
        audioPath = buildTargetFilePath({
          downloadDir,
          playlistName: track.playlistFolder,
          track,
          extension: "flac",
          trackNumber: track.track_number,
          year: track.year,
        });
      }

      const relPath = relative(playlistDir, audioPath).split(sep).join("/");
      lines.push(`#EXTINF:${durationSec},${artist} - ${title}`);
      lines.push(relPath);
    }

    return lines.join("\n") + "\n";
  }

  /**
   * Saves the extended .m3u8 manifest to:
   * <DownloadDir>/Playlists/<SanitizedPlaylistName>.m3u8
   * and optionally reveals it in the OS file explorer.
   */
  exportPlaylist(options: ExportPlaylistOptions): ExportPlaylistResult {
    const { playlistName, tracks, downloadDir, reveal = false } = options;
    const sanitizedName = sanitizeFilename(playlistName) || "Soulmate Playlist";
    const playlistDir = join(downloadDir, "Playlists");

    mkdirSync(playlistDir, { recursive: true });

    const filePath = join(playlistDir, `${sanitizedName}.m3u8`);
    const content = this.generateM3u8Content({
      playlistName,
      tracks,
      downloadDir,
      playlistDir,
    });

    writeFileSync(filePath, content, "utf-8");
    log.info(`[PlaylistExportService] Exported playlist to: ${filePath}`);

    if (reveal) {
      revealFileInFolderIfAllowed(filePath, "PlaylistExportService");
    }

    return {
      filePath,
      success: true,
      trackCount: tracks.length,
    };
  }
}
