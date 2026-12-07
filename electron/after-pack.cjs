const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32" || process.platform !== "win32") {
    return;
  }

  const exeName = `${context.packager.appInfo.productFilename || "Veriq"}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const icoPath = path.join(__dirname, "build", "icon.ico");

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
    return;
  }

  const version = context.packager.appInfo.version || "0.1.0";
  const rcOptions = {
    icon: icoPath,
    "file-version": version,
    "product-version": version,
    "version-string": {
      ProductName: "Veriq",
      FileDescription: "Veriq — Code Editor & Review",
      CompanyName: "Veriq",
      InternalName: "Veriq",
      OriginalFilename: exeName,
    },
  };

  try {
    const mod = await import("rcedit");
    const rceditFn = mod.rcedit || mod.default;
    if (typeof rceditFn === "function") {
      await rceditFn(exePath, rcOptions);
      console.log(`[Veriq AfterPack] Embedded Vq icon into ${exeName}`);
      return;
    }
  } catch (err) {
    console.warn(`[Veriq AfterPack] rcedit module fallback triggered: ${err.message}`);
  }

  const pkgJsonPath = require.resolve("rcedit/package.json");
  const binDir = path.join(path.dirname(pkgJsonPath), "bin");
  const rceditBin = fs.existsSync(path.join(binDir, "rcedit-x64.exe"))
    ? path.join(binDir, "rcedit-x64.exe")
    : path.join(binDir, "rcedit.exe");
  if (fs.existsSync(rceditBin)) {
    execFileSync(
      rceditBin,
      [
        exePath,
        "--set-icon",
        icoPath,
        "--set-file-version",
        version,
        "--set-product-version",
        version,
        "--set-version-string",
        "ProductName",
        "Veriq",
        "--set-version-string",
        "FileDescription",
        "Veriq — Code Editor & Review",
      ],
      { stdio: "inherit" }
    );
    console.log(`[Veriq AfterPack] Embedded Vq icon into ${exeName} via binary`);
  }
};
