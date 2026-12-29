import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  registerQueueHandlers,
  type QueueControllerDeps,
} from "./queueHandlers";
import {
  registerSystemHandlers,
  type SystemControllerDeps,
} from "./systemHandlers";

const mock = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
  showItemInFolder: vi.fn(),
  openPath: vi.fn(),
  search: vi.fn(),
  selectSource: vi.fn(),
  simulate: vi.fn(),
}));
vi.mock("electron", () => ({
  ipcMain: {
    handle: (
      name: string,
      handler: (event: unknown, ...args: unknown[]) => unknown,
    ) => mock.handlers.set(name, handler),
  },
  shell: { showItemInFolder: mock.showItemInFolder, openPath: mock.openPath },
  dialog: {},
}));
vi.mock("../config/env", () => ({ isTestEnvironment: () => false }));
vi.mock("../utils/logger", () => ({
  default: { warn: vi.fn(), error: vi.fn() },
}));

function invoke(name: string, ...args: unknown[]): unknown {
  const handler = mock.handlers.get(name);
  if (!handler) throw new Error(`Missing IPC handler: ${name}`);
  return handler({}, ...args);
}

describe("registered production IPC security contracts", () => {
  let root: string;
  let library: string;
  let outside: string;
  let inside: string;
  let escape: string;
  beforeEach(() => {
    vi.clearAllMocks();
    mock.handlers.clear();
    root = mkdtempSync(join(tmpdir(), "soulmate-ipc-fixture-"));
    library = join(root, "library");
    mkdirSync(library);
    outside = join(root, "outside.txt");
    inside = join(library, "inside.txt");
    escape = join(library, "escape.txt");
    writeFileSync(outside, "synthetic metadata");
    writeFileSync(inside, "synthetic metadata");
    symlinkSync(outside, escape);
    registerQueueHandlers({
      queueService: { getQueue: () => [], selectSource: mock.selectSource },
      slskdClient: { search: mock.search },
      libraryService: {},
      preferencesService: { getDownloadPath: () => library },
    } as unknown as QueueControllerDeps);
    registerSystemHandlers({
      updateService: { setSimulatedStatus: mock.simulate },
      preferencesService: {},
      queueService: {},
    } as unknown as SystemControllerDeps);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("rejects malformed search and select-source payloads before services", () => {
    expect(() => invoke("slskd:search", { query: "invalid" })).toThrow();
    expect(() => invoke("queue:select-source", { id: "fixture" })).toThrow();
    expect(mock.search).not.toHaveBeenCalled();
    expect(mock.selectSource).not.toHaveBeenCalled();
  });
  it("reveals only existing contained fixture paths, blocks outside and symlink escape", async () => {
    await expect(invoke("queue:open-folder", inside)).resolves.toBe(true);
    await expect(invoke("queue:open-folder", outside)).resolves.toBe(true);
    await expect(invoke("queue:open-folder", escape)).resolves.toBe(true);
    expect(mock.showItemInFolder).toHaveBeenCalledExactlyOnceWith(inside);
    expect(mock.openPath).toHaveBeenCalledTimes(2);
    expect(mock.openPath).toHaveBeenCalledWith(library);
  });
  it("does not allow simulated update state outside test mode", () => {
    expect(() =>
      invoke("update:simulate-status", { status: "downloaded" }),
    ).toThrow("disabled in production");
    expect(mock.simulate).not.toHaveBeenCalled();
  });
});
