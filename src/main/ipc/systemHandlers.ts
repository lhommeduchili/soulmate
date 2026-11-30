import { dialog, ipcMain } from "electron";
import { partialPreferencesSchema } from "../../shared/preferences";
import { UpdateStatusSchema } from "../../shared/schemas";
import { isTestEnvironment } from "../config/env";
import { PreferencesService } from "../services/PreferencesService";
import { QueueService } from "../services/QueueService";
import { UpdateService } from "../services/UpdateService";

export interface SystemControllerDeps {
  preferencesService: PreferencesService;
  queueService: QueueService;
  updateService: UpdateService;
}

export function registerSystemHandlers(deps: SystemControllerDeps): void {
  const { preferencesService, queueService, updateService } = deps;

  // Auto-Updater
  ipcMain.handle("update:status", () => updateService.getStatus());
  ipcMain.handle("update:check", () => updateService.checkForUpdates());
  ipcMain.handle("update:install", () => {
    updateService.quitAndInstall();
  });
  ipcMain.handle("update:simulate-status", (_, status: unknown) => {
    if (!isTestEnvironment()) {
      throw new Error("update:simulate-status is disabled in production");
    }
    const parsedStatus = UpdateStatusSchema.parse(status);
    updateService.setSimulatedStatus(parsedStatus);
    return updateService.getStatus();
  });

  // Preferences & Settings
  const handleGetPreferences = () => preferencesService.getPreferences();
  const handleSetPreferences = async (_: unknown, preferences: unknown) => {
    const parsedPreferences = partialPreferencesSchema.parse(preferences);
    const updated = preferencesService.updatePreferences(parsedPreferences);
    if (parsedPreferences.downloadSpeedLimit !== undefined) {
      await queueService.applyBandwidthLimit(
        parsedPreferences.downloadSpeedLimit,
      );
    }
    return updated;
  };

  ipcMain.handle("preferences:get", handleGetPreferences);
  ipcMain.handle("preferences:set", handleSetPreferences);
  ipcMain.handle("settings:get-preferences", handleGetPreferences);
  ipcMain.handle("settings:update-preferences", handleSetPreferences);

  ipcMain.handle("settings:select-directory", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ["openDirectory", "createDirectory"],
    });
    if (!canceled && filePaths.length > 0) {
      const selectedPath = filePaths[0];
      preferencesService.setDownloadPath(selectedPath);
      return selectedPath;
    }
    return null;
  });

  ipcMain.handle("settings:get-download-dir", () =>
    preferencesService.getDownloadPath(),
  );
}
