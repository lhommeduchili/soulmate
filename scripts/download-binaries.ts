import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import https from "https";

const VERSION = "0.24.5";
const BASE_URL = `https://github.com/slskd/slskd/releases/download/${VERSION}`;

const PLATFORMS = [
  {
    name: "darwin-x64",
    asset: `slskd-${VERSION}-osx-x64.zip`,
    binary: "slskd",
  },
  {
    name: "darwin-arm64",
    asset: `slskd-${VERSION}-osx-arm64.zip`,
    binary: "slskd",
  },
  {
    name: "win32-x64",
    asset: `slskd-${VERSION}-win-x64.zip`,
    binary: "slskd.exe",
  },
  {
    name: "linux-x64",
    asset: `slskd-${VERSION}-linux-x64.zip`,
    binary: "slskd",
  },
] as const;

const RESOURCES_DIR = path.join(process.cwd(), "resources");

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https
      .get(url, (response) => {
        if (
          (response.statusCode === 302 || response.statusCode === 301) &&
          response.headers.location
        ) {
          file.close();
          downloadFile(response.headers.location, dest)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (response.statusCode !== 200) {
          file.close();
          fs.unlink(dest, () => {});
          reject(
            new Error(`Failed to download ${url}: ${response.statusCode}`),
          );
          return;
        }
        response.pipe(file);
        file.on("finish", () => {
          file.close();
          resolve();
        });
      })
      .on("error", (err) => {
        file.close();
        fs.unlink(dest, () => {});
        reject(err);
      });
  });
}

async function main(): Promise<void> {
  console.log(`[Binaries] Downloading slskd v${VERSION}...`);

  for (const plat of PLATFORMS) {
    const platformDir = path.join(RESOURCES_DIR, plat.name);
    const downloadPath = path.join(platformDir, "download.zip");

    if (!fs.existsSync(platformDir)) {
      fs.mkdirSync(platformDir, { recursive: true });
    }

    const finalBinaryPath = path.join(platformDir, plat.binary);
    if (fs.existsSync(finalBinaryPath)) {
      console.log(`[Binaries] ${plat.name} already exists. Skipping.`);
      continue;
    }

    const url = `${BASE_URL}/${plat.asset}`;
    console.log(`[Binaries] Downloading for ${plat.name} from ${url}...`);
    try {
      await downloadFile(url, downloadPath);

      console.log(`[Binaries] Extracting ${plat.name}...`);
      // Windows ships bsdtar, which extracts ZIP without a dependency on unzip.
      // Use separate argv elements; filenames and paths never enter a shell.
      const windows = process.platform === "win32";
      execFileSync(
        windows ? "tar.exe" : "unzip",
        windows
          ? ["-xf", downloadPath, "-C", platformDir]
          : ["-o", downloadPath, "-d", platformDir],
        { stdio: "inherit" },
      );
      if (!fs.existsSync(finalBinaryPath)) {
        throw new Error(`Archive did not contain ${plat.binary}`);
      }

      fs.unlinkSync(downloadPath);

      if (!plat.name.startsWith("win") && process.platform !== "win32") {
        fs.chmodSync(finalBinaryPath, 0o755);

        if (plat.name.startsWith("darwin") && process.platform === "darwin") {
          console.log(`[Binaries] Ad-hoc signing ${plat.name}...`);
          try {
            execFileSync("codesign", [
              "--force",
              "--sign",
              "-",
              finalBinaryPath,
            ]);
            console.log(`[Binaries] Successfully signed ${plat.name}`);
          } catch (signError) {
            console.error(`[Binaries] Failed to sign ${plat.name}:`, signError);
          }
        }
      }

      console.log(`[Binaries] ${plat.name} ready.`);
    } catch (error) {
      console.error(`[Binaries] Failed to setup ${plat.name}:`, error);
      throw error;
    }
  }

  console.log("[Binaries] All Done.");
}

void main().catch(() => {
  process.exitCode = 1;
});
