import { BrowserWindow, ipcMain } from "electron";
import { Track } from "../../shared/types";
import {
  normalizeTracks,
  ParseSetlistPayloadSchema,
  SaveSetlistPayloadSchema,
  StringQuerySchema,
} from "../../shared/schemas";
import { parseSetlist } from "../utils/setlistParser";
import { SpotifyService } from "../services/SpotifyService";
import { YoutubeService } from "../services/YoutubeService";
import { SoundCloudService } from "../services/SoundCloudService";
import { BandcampService } from "../services/BandcampService";

export interface IngestionControllerDeps {
  spotifyService: SpotifyService;
  youtubeService: YoutubeService;
  soundCloudService: SoundCloudService;
  bandcampService: BandcampService;
  setlistsStore: Map<string, Track[]>;
}

export function registerIngestionHandlers(deps: IngestionControllerDeps): void {
  const {
    spotifyService,
    youtubeService,
    soundCloudService,
    bandcampService,
    setlistsStore,
  } = deps;

  // Spotify
  ipcMain.handle("spotify:login", async () => {
    const success = await spotifyService.login();
    if (success) {
      BrowserWindow.getAllWindows().forEach((win) => {
        win.webContents.send("spotify:connected");
      });
    }
  });
  ipcMain.handle("spotify:status", () => spotifyService.isAuthenticated());
  ipcMain.handle("spotify:playlists", () => spotifyService.getPlaylists());
  ipcMain.handle("spotify:search", (_, query: unknown) => {
    const q = StringQuerySchema.parse(query);
    return spotifyService.searchPlaylists(q);
  });
  ipcMain.handle("spotify:tracks", (_, playlistId: unknown) => {
    const id = StringQuerySchema.parse(playlistId);
    return spotifyService.getPlaylistTracks(id);
  });
  ipcMain.handle("spotify:getPlaylist", (_, url: unknown) => {
    const parsedUrl = StringQuerySchema.parse(url);
    return spotifyService.getPlaylist(parsedUrl);
  });
  ipcMain.handle("spotify:logout", () => spotifyService.logout());

  // YouTube
  ipcMain.handle("youtube:getPlaylist", (_, url: unknown) => {
    const parsedUrl = StringQuerySchema.parse(url);
    return youtubeService.getPlaylist(parsedUrl);
  });
  ipcMain.handle("youtube:tracks", (_, id: unknown) => {
    const parsedId = StringQuerySchema.parse(id);
    return youtubeService.getPlaylistTracks(parsedId);
  });

  // SoundCloud
  ipcMain.handle("soundcloud:getPlaylist", (_, url: unknown) => {
    const parsedUrl = StringQuerySchema.parse(url);
    return soundCloudService.getPlaylist(parsedUrl);
  });
  ipcMain.handle("soundcloud:tracks", (_, id: unknown) => {
    const parsedId = StringQuerySchema.parse(id);
    return soundCloudService.getTracks(parsedId);
  });

  // Bandcamp
  ipcMain.handle("bandcamp:getPlaylist", (_, url: unknown) => {
    const parsedUrl = StringQuerySchema.parse(url);
    return bandcampService.getPlaylist(parsedUrl);
  });
  ipcMain.handle("bandcamp:tracks", (_, id: unknown) => {
    const parsedId = StringQuerySchema.parse(id);
    return bandcampService.getTracks(parsedId);
  });

  // DJ Setlist Batch Import
  ipcMain.handle("setlist:parse", (_, payload: unknown) => {
    const { content, filename } = ParseSetlistPayloadSchema.parse(payload);
    return parseSetlist(content, filename);
  });

  ipcMain.handle("setlist:save", (_, payload: unknown) => {
    const { id, tracks } = SaveSetlistPayloadSchema.parse(payload);
    setlistsStore.set(id, normalizeTracks(tracks, "Setlist Import"));
    return true;
  });

  ipcMain.handle("setlist:get-tracks", (_, id: unknown) => {
    const parsedId = StringQuerySchema.parse(id);
    return setlistsStore.get(parsedId) || [];
  });
}
