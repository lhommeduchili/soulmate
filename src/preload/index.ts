import { contextBridge, ipcRenderer } from "electron";
import { SoulmateApi } from "../shared/api";
import { AppPreferences } from "../shared/preferences";
import { DownloadItem, UpdateStatus } from "../shared/types";

const api: SoulmateApi = {
  spotify: {
    login: () => ipcRenderer.invoke("spotify:login"),
    logout: () => ipcRenderer.invoke("spotify:logout"),
    getPlaylists: () => ipcRenderer.invoke("spotify:playlists"),
    search: (query) => ipcRenderer.invoke("spotify:search", query),
    status: () => ipcRenderer.invoke("spotify:status"),
    getPlaylist: (url) => ipcRenderer.invoke("spotify:getPlaylist", url),
    getTracks: (playlistId) => ipcRenderer.invoke("spotify:tracks", playlistId),
    onConnected: (callback) => {
      const subscription = () => callback();
      ipcRenderer.on("spotify:connected", subscription);
      return () => {
        ipcRenderer.removeListener("spotify:connected", subscription);
      };
    },
  },
  youtube: {
    getPlaylist: (url) => ipcRenderer.invoke("youtube:getPlaylist", url),
    getTracks: (playlistId) => ipcRenderer.invoke("youtube:tracks", playlistId),
  },
  soundcloud: {
    getPlaylist: (url) => ipcRenderer.invoke("soundcloud:getPlaylist", url),
    getTracks: (playlistId) =>
      ipcRenderer.invoke("soundcloud:tracks", playlistId),
  },
  bandcamp: {
    getPlaylist: (url) => ipcRenderer.invoke("bandcamp:getPlaylist", url),
    getTracks: (playlistId) =>
      ipcRenderer.invoke("bandcamp:tracks", playlistId),
  },
  slskd: {
    search: (query) => ipcRenderer.invoke("slskd:search", query),
    status: () => ipcRenderer.invoke("slskd:status"),
  },
  queue: {
    start: (payload) => ipcRenderer.invoke("queue:start", payload),
    exportPlaylist: (payload) =>
      ipcRenderer.invoke("queue:export-playlist", payload),
    setPriority: (formats) => ipcRenderer.invoke("queue:set-priority", formats),
    getPriority: () => ipcRenderer.invoke("queue:get-priority"),
    cancel: (id) => ipcRenderer.invoke("queue:cancel", id),
    retry: (id) => ipcRenderer.invoke("queue:retry", id),
    retryWithQuery: (payload) =>
      ipcRenderer.invoke("queue:retry-with-query", payload),
    searchSources: (payload) =>
      ipcRenderer.invoke("queue:search-sources", payload),
    selectSource: (payload) =>
      ipcRenderer.invoke("queue:select-source", payload),
    clear: () => ipcRenderer.invoke("queue:clear"),
    get: () => ipcRenderer.invoke("queue:get"),
    pauseAll: () => ipcRenderer.invoke("queue:pause-all"),
    resumeAll: () => ipcRenderer.invoke("queue:resume-all"),
    clearCompleted: () => ipcRenderer.invoke("queue:clear-completed"),
    openFolder: (filePath) => ipcRenderer.invoke("queue:open-folder", filePath),
    onUpdate: (callback) => {
      const subscription = (_event: unknown, queue: DownloadItem[]) =>
        callback(queue);
      ipcRenderer.on("queue:update", subscription);
      return () => {
        ipcRenderer.removeListener("queue:update", subscription);
      };
    },
  },
  media: {
    getPreviewUrl: (filePath) =>
      `soulmate-media://stream?path=${encodeURIComponent(filePath)}`,
  },
  crate: {
    exportRekordbox: (payload) =>
      ipcRenderer.invoke("crate:export-rekordbox", payload),
    exportSerato: (payload) =>
      ipcRenderer.invoke("crate:export-serato", payload),
    exportTraktor: (payload) =>
      ipcRenderer.invoke("crate:export-traktor", payload),
  },
  library: {
    checkTracks: (tracks, playlistName) =>
      ipcRenderer.invoke("library:check-tracks", tracks, playlistName),
  },
  setlist: {
    parse: (content, filename) =>
      ipcRenderer.invoke("setlist:parse", { content, filename }),
    save: (payload) => ipcRenderer.invoke("setlist:save", payload),
    getTracks: (id) => ipcRenderer.invoke("setlist:get-tracks", id),
  },
  update: {
    getStatus: () => ipcRenderer.invoke("update:status"),
    check: () => ipcRenderer.invoke("update:check"),
    install: () => ipcRenderer.invoke("update:install"),
    simulateStatus: (status) =>
      ipcRenderer.invoke("update:simulate-status", status),
    onStatusChange: (callback) => {
      const subscription = (_event: unknown, status: UpdateStatus) =>
        callback(status);
      ipcRenderer.on("update:status-changed", subscription);
      return () => {
        ipcRenderer.removeListener("update:status-changed", subscription);
      };
    },
  },
  preferences: {
    get: () => ipcRenderer.invoke("preferences:get") as Promise<AppPreferences>,
    set: (preferences) =>
      ipcRenderer.invoke(
        "preferences:set",
        preferences,
      ) as Promise<AppPreferences>,
  },
  settings: {
    selectDirectory: () =>
      ipcRenderer.invoke("settings:select-directory") as Promise<string | null>,
    getDownloadDir: () =>
      ipcRenderer.invoke("settings:get-download-dir") as Promise<string>,
    getPreferences: () =>
      ipcRenderer.invoke("preferences:get") as Promise<AppPreferences>,
    updatePreferences: (preferences) =>
      ipcRenderer.invoke(
        "preferences:set",
        preferences,
      ) as Promise<AppPreferences>,
  },
};

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld("api", api);
  } catch (error) {
    console.error(error);
  }
} else {
  throw new Error(
    "Security violation: contextIsolation must be enabled in preload.",
  );
}
