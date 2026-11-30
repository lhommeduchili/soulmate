const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

function loadDotEnvIfPresent() {
  const envPath = path.resolve(__dirname, "../.env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line
      .slice(eqIndex + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnvIfPresent();

exports.default = async function afterSign(context) {
  const { electronPlatformName, appOutDir } = context;

  if (electronPlatformName !== "darwin") {
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(appOutDir, `${appName}.app`);

  // ── Tier 2: Notarize (if Apple Developer credentials are present) ────────
  if (
    process.env.APPLE_ID &&
    process.env.APPLE_ID_PASSWORD &&
    process.env.APPLE_TEAM_ID
  ) {
    console.log(`  • Notarizing ${appName}...`);
    const { notarize } = require("@electron/notarize");

    return await notarize({
      appBundleId: "com.soulmate.app",
      appPath,
      appleId: process.env.APPLE_ID,
      appleIdPassword: process.env.APPLE_ID_PASSWORD,
      teamId: process.env.APPLE_TEAM_ID,
    });
  }

  // ── Tier 1: Ad-hoc deep sign (no Apple Developer account) ────────────────
  // electron-builder's identity: "-" signs the main bundle, but nested
  // binaries in Contents/Resources (like slskd) may not be covered.
  // Deep-sign the entire .app to ensure all executables carry an ad-hoc
  // signature, which lets macOS run them on Apple Silicon and upgrades
  // Gatekeeper behavior from "move to trash" → "right-click → Open".
  console.log(
    `  • Notarization skipped (no Apple credentials). Ad-hoc deep signing ${appName}...`,
  );

  try {
    execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], {
      stdio: "inherit",
    });
    console.log(`  • Ad-hoc deep signing complete for ${appName}.`);
  } catch (error) {
    console.error(
      `  ✗ Ad-hoc deep signing failed for ${appName}:`,
      error instanceof Error ? error.message : String(error),
    );
  }
};
