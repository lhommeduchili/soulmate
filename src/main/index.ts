import {
  app,
  shell,
  BrowserWindow,
  protocol,
  net,
  nativeImage,
  session,
} from "electron";
import { join, resolve, extname } from "path";
import { pathToFileURL } from "url";
import { existsSync } from "fs";
import { electronApp, optimizer, is } from "@electron-toolkit/utils";
import { isTestEnvironment } from "./config/env";
import { isAllowedMediaPath, isSafeExternalOpenUrl } from "./utils/security";
import { SlskdService } from "./services/SlskdService";
import { SpotifyService } from "./services/SpotifyService";
import { SlskdClient } from "./services/SlskdClient";
import { QueueService } from "./services/QueueService";
import { YoutubeService } from "./services/YoutubeService";
import { SoundCloudService } from "./services/SoundCloudService";
import { BandcampService } from "./services/BandcampService";
import { PreferencesService } from "./services/PreferencesService";
import { LibraryService } from "./services/LibraryService";
import { store } from "./store";
import { PlaylistExportService } from "./services/PlaylistExportService";
import { UpdateService } from "./services/UpdateService";
import { Track } from "../shared/types";
import { registerIPCHandlers } from "./ipc";
import log from "./utils/logger";
import {
  StringQuerySchema,
  FormatsSchema,
  TrackSchema,
  TracksArraySchema,
  ExportPlaylistPayloadSchema,
  RetryWithQueryPayloadSchema,
  SearchSourcesPayloadSchema,
  SelectSourcePayloadSchema,
  ParseSetlistPayloadSchema,
  SaveSetlistPayloadSchema,
} from "../shared/schemas";

export {
  StringQuerySchema,
  FormatsSchema,
  TrackSchema,
  TracksArraySchema,
  ExportPlaylistPayloadSchema,
  RetryWithQueryPayloadSchema,
  SearchSourcesPayloadSchema,
  SelectSourcePayloadSchema,
  ParseSetlistPayloadSchema,
  SaveSetlistPayloadSchema,
};

// Register custom media scheme for in-app track auditioning before app is ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: "soulmate-media",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

// Set app name specifically for macOS Dock
app.name = "soulmate";
app.setName("soulmate");

function resolveAppIconPath(): string | undefined {
  const candidates = [
    join(__dirname, "../../build/icon.png"),
    join(app.getAppPath(), "build/icon.png"),
    join(process.resourcesPath, "icon.png"),
  ];
  return candidates.find((candidate) => existsSync(candidate));
}

function applyMacDockIcon(): void {
  if (process.platform !== "darwin") return;
  if (isTestEnvironment()) {
    app.dock?.hide();
    return;
  }
  if (app.isPackaged) return;
  try {
    const iconPath = resolveAppIconPath();
    if (!iconPath) return;
    const dockIcon = nativeImage.createFromPath(iconPath);
    if (!dockIcon.isEmpty()) {
      app.dock?.setIcon(dockIcon);
    }
  } catch {
    // Ignored in case icon is missing
  }
}

applyMacDockIcon();

if (process.env.TEST_USER_DATA_DIR) {
  app.setPath("userData", process.env.TEST_USER_DATA_DIR);
}

const preferencesService = new PreferencesService();
const slskdService = new SlskdService(preferencesService);
const soundCloudService = new SoundCloudService();
const bandcampService = new BandcampService();
const youtubeService = new YoutubeService();
const spotifyService = new SpotifyService(
  preferencesService,
  soundCloudService,
  bandcampService,
  youtubeService,
);
const slskdClient = new SlskdClient();
const libraryService = new LibraryService(store.get("playlistFiles"), (files) =>
  store.set("playlistFiles", files),
);
const playlistExportService = new PlaylistExportService(libraryService);
const updateService = new UpdateService();
const queueService = new QueueService(
  slskdClient,
  preferencesService,
  undefined,
  libraryService,
  playlistExportService,
);
const setlistsStore = new Map<string, Track[]>();

function setupDeepLinkProtocol(): void {
  if (!isTestEnvironment()) {
    if (process.defaultApp) {
      if (process.argv.length >= 2) {
        app.setAsDefaultProtocolClient("soulmate", process.execPath, [
          resolve(process.argv[1]),
        ]);
      }
    } else {
      app.setAsDefaultProtocolClient("soulmate");
    }

    const gotTheLock = app.requestSingleInstanceLock();
    if (!gotTheLock) {
      app.quit();
      return;
    }
  }

  app.on("second-instance", (_, argv) => {
    if (process.platform === "win32") {
      const url = argv.find((arg) => arg.startsWith("soulmate://"));
      if (url) {
        spotifyService.handleCallback(url).catch((err) => {
          log.error("[Main] Deep link error:", err);
        });
      }
    }
  });

  app.on("open-url", (event, url) => {
    event.preventDefault();
    if (typeof url === "string" && url.startsWith("soulmate://")) {
      spotifyService.handleCallback(url).catch((err) => {
        log.error("[Main] Deep link error:", err);
      });
    } else {
      log.warn(`[Main] Ignored unexpected deep-link URL: ${String(url)}`);
    }
  });
}

setupDeepLinkProtocol();

function registerMediaProtocolHandler(): void {
  const allowedExtensions = new Set([
    ".flac",
    ".mp3",
    ".wav",
    ".aiff",
    ".m4a",
    ".ogg",
  ]);

  protocol.handle("soulmate-media", async (request) => {
    try {
      const parsedUrl = new URL(request.url);
      const rawPath =
        parsedUrl.searchParams.get("path") ||
        decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ""));
      if (!rawPath || !existsSync(rawPath)) {
        return new Response("Media not found", { status: 404 });
      }

      const downloadDir = preferencesService.getDownloadPath();
      const knownQueuePaths = queueService
        .getQueue()
        .flatMap((item) => [item.targetPath, item.filePath])
        .filter((p): p is string => Boolean(p));

      if (!isAllowedMediaPath(rawPath, downloadDir, knownQueuePaths)) {
        log.warn(
          "[Main] Blocked soulmate-media access outside allowed download directory",
        );
        return new Response("Forbidden", { status: 403 });
      }

      const ext = extname(rawPath).toLowerCase();
      if (!allowedExtensions.has(ext)) {
        return new Response("Unsupported media type", { status: 415 });
      }

      return net.fetch(pathToFileURL(rawPath).toString());
    } catch (err) {
      log.error("[Main] Error handling soulmate-media request:", err);
      return new Response("Internal Server Error", { status: 500 });
    }
  });
}

function createWindow(): void {
  const appIconPath = resolveAppIconPath();
  const isTest = isTestEnvironment();

  const mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 950,
    minHeight: 600,
    ...(isTest ? { x: -10000, y: -10000 } : {}),
    show: false,
    paintWhenInitiallyHidden: true,
    autoHideMenuBar: true,
    backgroundColor: "#000000",
    title: "soulmate",
    ...(process.platform !== "darwin" && appIconPath
      ? { icon: appIconPath }
      : {}),
    ...(process.platform === "darwin"
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : {}),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.on("ready-to-show", () => {
    if (isTest) {
      mainWindow.setPosition(-10000, -10000);
      return;
    }
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (isSafeExternalOpenUrl(details.url)) {
      void shell.openExternal(details.url);
    } else {
      log.warn(`[Main] Blocked unsafe external URL: ${details.url}`);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    const allowedDevOrigin =
      is.dev && process.env["ELECTRON_RENDERER_URL"]
        ? new URL(process.env["ELECTRON_RENDERER_URL"]).origin
        : null;
    try {
      const parsed = new URL(targetUrl);
      const isAllowedDev =
        allowedDevOrigin !== null && parsed.origin === allowedDevOrigin;
      const isLocalFile = parsed.protocol === "file:";
      if (!isAllowedDev && !isLocalFile) {
        log.warn(`[Main] Blocked unexpected navigation to: ${targetUrl}`);
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on("did-finish-load", () => {
    mainWindow.webContents.send("queue:update", queueService.getQueue());
  });

  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    void mainWindow.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    void mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

void app.whenReady().then(() => {
  electronApp.setAppUserModelId("com.soulmate");
  applyMacDockIcon();

  slskdService
    .start()
    .then(() => {
      const config = slskdService.getApiConfig();
      slskdClient.configure(config.port, config.apiKey);
      log.info("[Main] Slskd Client Configured");
      void queueService.applyBandwidthLimit();
    })
    .catch((err) => {
      log.error("[Main] Failed to start SlskdService:", err);
    });

  app.on("browser-window-created", (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  session.defaultSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => {
      callback(false);
    },
  );

  registerMediaProtocolHandler();

  registerIPCHandlers({
    spotifyService,
    youtubeService,
    soundCloudService,
    bandcampService,
    setlistsStore,
    slskdClient,
    queueService,
    libraryService,
    preferencesService,
    updateService,
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("before-quit", () => {
  queueService.stop();
  slskdService.stop();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

process.on("SIGTERM", () => {
  log.info("[Main] SIGTERM received. Quitting...");
  app.quit();
});

process.on("SIGINT", () => {
  log.info("[Main] SIGINT received. Quitting...");
  app.quit();
});
