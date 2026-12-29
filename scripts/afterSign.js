const { execFileSync } = require("child_process");
const path = require("path");

// Deliberate ad-hoc distribution: never discover or use keychain identities,
// environment credentials or notarization services. Developer ID distribution
// requires a separately approved signing configuration.
exports.default = async function afterSign(context) {
  const { electronPlatformName, appOutDir } = context;
  if (electronPlatformName !== "darwin") return;

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(appOutDir, `${appName}.app`);
  console.log(`  • Ad-hoc deep signing ${appName}...`);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], {
    stdio: "inherit",
  });
  execFileSync("codesign", ["--verify", "--deep", "--strict", appPath], {
    stdio: "inherit",
  });
  // codesign -dv writes its inspection output to stderr, by design.
  const { spawnSync } = require("child_process");
  const inspection = spawnSync("codesign", ["-dv", "--verbose=4", appPath], {
    encoding: "utf8",
  });
  if (
    inspection.status !== 0 ||
    !/^Signature=adhoc$/m.test(inspection.stderr) ||
    !/^TeamIdentifier=not set$/m.test(inspection.stderr)
  ) {
    throw new Error("Expected ad-hoc signature without a TeamIdentifier");
  }
  console.log(`  • Ad-hoc signature verified for ${appName}.`);
};
