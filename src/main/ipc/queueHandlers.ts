import { ipcMain, shell } from "electron";
import { existsSync } from "fs";
import { Track } from "../../shared/types";
import {
  ExportCratePayloadSchema,
  ExportPlaylistPayloadSchema,
  FormatsSchema,
  normalizeTracks,
  OptionalFilePathSchema,
  RetryWithQueryPayloadSchema,
  SearchSourcesPayloadSchema,
  SelectSourcePayloadSchema,
  StartQueuePayloadSchema,
  StringQuerySchema,
  TracksArraySchema,
} from "../../shared/schemas";
import { isTestEnvironment } from "../config/env";
import { isAllowedMediaPath } from "../utils/security";
import log from "../utils/logger";
import { SlskdClient } from "../services/SlskdClient";
import { QueueService } from "../services/QueueService";
import { LibraryService } from "../services/LibraryService";
import { PreferencesService } from "../services/PreferencesService";

export interface QueueControllerDeps {
  slskdClient: SlskdClient;
  queueService: QueueService;
  libraryService: LibraryService;
  preferencesService: PreferencesService;
}

function parseCrateExportInput(payload: unknown): {
  playlistName: string;
  tracks?: Track[];
  reveal: boolean;
  fileName?: string;
} {
  if (typeof payload === "string") {
    return {
      playlistName: StringQuerySchema.parse(payload),
      reveal: true,
    };
  }
  if (payload && typeof payload === "object") {
    const parsed = ExportCratePayloadSchema.parse(payload);
    return {
      playlistName: parsed.playlistName,
      tracks: parsed.tracks ? normalizeTracks(parsed.tracks) : undefined,
      reveal: parsed.reveal ?? true,
      fileName: parsed.fileName,
    };
  }
  return {
    playlistName: "Soulmate Playlist",
    reveal: true,
  };
}

export function registerQueueHandlers(deps: QueueControllerDeps): void {
  const { slskdClient, queueService, libraryService, preferencesService } =
    deps;

  // Slskd
  ipcMain.handle("slskd:search", (_, query: unknown) => {
    const q = StringQuerySchema.parse(query);
    return slskdClient.search(q);
  });
  ipcMain.handle("slskd:status", () =>
    slskdClient.getSoulseekConnectionState(),
  );

  // Queue
  const handleStartDownload = (_: unknown, payload: unknown) => {
    const parsed = StartQueuePayloadSchema.parse(payload);
    if (Array.isArray(parsed)) {
      return queueService.processPlaylist(normalizeTracks(parsed));
    }
    return queueService.processPlaylist(
      normalizeTracks(parsed.tracks),
      parsed.playlistName,
    );
  };

  ipcMain.handle("queue:start", handleStartDownload);
  ipcMain.handle("download:start", handleStartDownload);

  ipcMain.handle("queue:set-priority", (_, formats: unknown) => {
    const parsedFormats = FormatsSchema.parse(formats);
    return queueService.setFormatPriority(parsedFormats);
  });
  ipcMain.handle("queue:get-priority", () => queueService.getFormatPriority());

  ipcMain.handle("queue:cancel", (_, id: unknown) => {
    const parsedId = StringQuerySchema.parse(id);
    return queueService.cancel(parsedId);
  });
  ipcMain.handle("queue:retry", (_, id: unknown) => {
    const parsedId = StringQuerySchema.parse(id);
    return queueService.retry(parsedId);
  });
  ipcMain.handle("queue:retry-with-query", (_, payload: unknown) => {
    const parsed = RetryWithQueryPayloadSchema.parse(payload);
    return queueService.retryWithQuery(parsed.id, parsed.customQuery);
  });
  ipcMain.handle("queue:search-sources", (_, payload: unknown) => {
    const parsed = SearchSourcesPayloadSchema.parse(payload);
    return queueService.searchSources(parsed.id, parsed.query);
  });
  ipcMain.handle("queue:select-source", (_, payload: unknown) => {
    const parsed = SelectSourcePayloadSchema.parse(payload);
    return queueService.selectSource(parsed.id, parsed);
  });
  ipcMain.handle("queue:clear", () => queueService.clear());
  ipcMain.handle("queue:get", () => queueService.getQueue());
  ipcMain.handle("queue:pause-all", () => queueService.pauseAll());
  ipcMain.handle("queue:resume-all", () => queueService.resumeAll());
  ipcMain.handle("queue:clear-completed", () => queueService.clearCompleted());

  ipcMain.handle("queue:open-folder", async (_, rawFilePath: unknown) => {
    try {
      const filePath = OptionalFilePathSchema.parse(rawFilePath);
      if (isTestEnvironment()) {
        return true;
      }

      const downloadDir = preferencesService.getDownloadPath();
      const knownQueuePaths = queueService
        .getQueue()
        .flatMap((item) => [item.targetPath, item.filePath])
        .filter((p): p is string => Boolean(p));

      if (filePath) {
        if (
          existsSync(filePath) &&
          isAllowedMediaPath(filePath, downloadDir, knownQueuePaths)
        ) {
          shell.showItemInFolder(filePath);
          return true;
        }
        log.warn(
          "[Main] Blocked queue:open-folder for path outside allowed library",
        );
      }
      if (existsSync(downloadDir)) {
        await shell.openPath(downloadDir);
      }
      return true;
    } catch (err) {
      log.error("[Main] Failed to open folder or reveal item:", err);
      return false;
    }
  });

  ipcMain.handle("queue:export-playlist", async (_, payload: unknown) => {
    let playlistName = "Soulmate Playlist";
    let tracks: Track[] | undefined;
    let reveal = true;

    if (typeof payload === "string") {
      playlistName = StringQuerySchema.parse(payload);
    } else if (payload && typeof payload === "object") {
      const parsed = ExportPlaylistPayloadSchema.parse(payload);
      playlistName = parsed.playlistName;
      if (parsed.tracks) {
        tracks = normalizeTracks(parsed.tracks);
      }
      if (parsed.reveal !== undefined) {
        reveal = parsed.reveal;
      }
    }

    return queueService.exportPlaylist({ playlistName, tracks, reveal });
  });

  // DJ Performance Crate Exports
  ipcMain.handle("crate:export-rekordbox", async (_, payload: unknown) =>
    queueService.exportRekordboxCrate(parseCrateExportInput(payload)),
  );
  ipcMain.handle("crate:export-serato", async (_, payload: unknown) =>
    queueService.exportSeratoCrate(parseCrateExportInput(payload)),
  );
  ipcMain.handle("crate:export-traktor", async (_, payload: unknown) =>
    queueService.exportTraktorCrate(parseCrateExportInput(payload)),
  );

  // Local Library Duplicate Detection
  ipcMain.handle(
    "library:check-tracks",
    (_, tracks: unknown, playlistName: unknown) => {
      const parsedTracks = TracksArraySchema.parse(tracks);
      const downloadDir = preferencesService.getDownloadPath();
      return libraryService.checkTracks(
        normalizeTracks(parsedTracks),
        downloadDir,
        StringQuerySchema.optional().parse(playlistName),
      );
    },
  );
}
