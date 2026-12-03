import {
  copyFileSync,
  cpSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "fs";
import { execFileSync } from "child_process";
import { dirname, join, resolve } from "path";
import { tmpdir } from "os";
import { deflateSync, inflateSync } from "zlib";

interface DecodedPng {
  width: number;
  height: number;
  rgba: Uint8Array;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buffer: Buffer): DecodedPng {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Invalid PNG signature");
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const chunkData = buffer.subarray(dataStart, dataEnd);

    if (type === "IHDR") {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlace = chunkData[12];
    } else if (type === "IDAT") {
      idatChunks.push(chunkData);
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (
    bitDepth !== 8 ||
    (colorType !== 6 && colorType !== 2) ||
    interlace !== 0
  ) {
    throw new Error(
      `Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}`,
    );
  }

  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const unfiltered = new Uint8Array(height * stride);

  for (let y = 0; y < height; y++) {
    const filterOffset = y * (stride + 1);
    const filterType = raw[filterOffset];
    const rowStart = y * stride;
    const prevRowStart = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const rawByte = raw[filterOffset + 1 + x];
      const left = x >= bpp ? unfiltered[rowStart + x - bpp] : 0;
      const up = y > 0 ? unfiltered[prevRowStart + x] : 0;
      const upLeft = y > 0 && x >= bpp ? unfiltered[prevRowStart + x - bpp] : 0;

      let val = 0;
      switch (filterType) {
        case 0:
          val = rawByte;
          break;
        case 1:
          val = (rawByte + left) & 0xff;
          break;
        case 2:
          val = (rawByte + up) & 0xff;
          break;
        case 3:
          val = (rawByte + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          val = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG filter type: ${filterType}`);
      }
      unfiltered[rowStart + x] = val;
    }
  }

  if (colorType === 6) {
    return { width, height, rgba: unfiltered };
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < unfiltered.length; i += 3, j += 4) {
    rgba[j] = unfiltered[i];
    rgba[j + 1] = unfiltered[i + 1];
    rgba[j + 2] = unfiltered[i + 2];
    rgba[j + 3] = 255;
  }
  return { width, height, rgba };
}

function makeChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const outRowStart = y * (stride + 1);
    raw[outRowStart] = 0; // filter None
    const inRowStart = y * stride;
    raw.set(rgba.subarray(inRowStart, inRowStart + stride), outRowStart + 1);
  }

  const compressed = deflateSync(raw, { level: 6 });

  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function sampleRgba(
  src: DecodedPng,
  u: number,
  v: number,
): [number, number, number, number] {
  const fx = clamp(u, 0, src.width - 1);
  const fy = clamp(v, 0, src.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, src.width - 1);
  const y1 = Math.min(y0 + 1, src.height - 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = (y0 * src.width + x0) * 4;
  const i10 = (y0 * src.width + x1) * 4;
  const i01 = (y1 * src.width + x0) * 4;
  const i11 = (y1 * src.width + x1) * 4;

  const channel = (offset: number): number => {
    const top = src.rgba[i00 + offset] * (1 - tx) + src.rgba[i10 + offset] * tx;
    const bot = src.rgba[i01 + offset] * (1 - tx) + src.rgba[i11 + offset] * tx;
    return top * (1 - ty) + bot * ty;
  };

  return [channel(0), channel(1), channel(2), channel(3)];
}

function renderSquircleIconAtSize(
  src: DecodedPng,
  size: number,
  marginRatio: number,
  radiusRatio: number,
): Buffer {
  const margin = size * marginRatio;
  const bodySize = size - margin * 2;
  const half = bodySize / 2;
  const radius = bodySize * radiusRatio;
  const center = (size - 1) / 2;
  const innerHalf = half - radius;
  const scale = (src.width - 1) / Math.max(1, bodySize - 1);
  const rimScale = size / 1024;
  const supersample = size <= 128 ? 2 : 1;
  const invSamples = 1 / (supersample * supersample);

  const rgba = new Uint8Array(size * size * 4);

  // Cyber-Izakaya / Ghost in the Shell double-contour squircle rim palette
  const BONE = [215, 208, 195] as const;
  const MAGENTA = [214, 51, 108] as const;
  const GREEN = [101, 214, 133] as const;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - center) - innerHalf;
      const dy = Math.abs(y - center) - innerHalf;
      const qx = Math.max(dx, 0);
      const qy = Math.max(dy, 0);
      const dist = Math.hypot(qx, qy) + Math.min(Math.max(dx, dy), 0) - radius;

      const outIdx = (y * size + x) * 4;
      const coverage = clamp(0.5 - dist, 0, 1);

      if (coverage <= 0) {
        rgba[outIdx] = 0;
        rgba[outIdx + 1] = 0;
        rgba[outIdx + 2] = 0;
        rgba[outIdx + 3] = 0;
        continue;
      }

      let r = 0;
      let g = 0;
      let b = 0;

      for (let sy = 0; sy < supersample; sy++) {
        for (let sx = 0; sx < supersample; sx++) {
          const px = x + (sx + 0.5) / supersample - 0.5;
          const py = y + (sy + 0.5) / supersample - 0.5;
          const u = (px - margin) * scale;
          const v = (py - margin) * scale;
          const [sr, sg, sb, sa] = sampleRgba(src, u, v);
          const alphaNorm = sa / 255;
          r += sr * alphaNorm;
          g += sg * alphaNorm;
          b += sb * alphaNorm;
        }
      }

      r *= invSamples;
      g *= invSamples;
      b *= invSamples;

      // Double-contour squircle seal rim (magenta top-left / green bottom-right + bone inner rule)
      const diag = x - center + (y - center);
      const rimAccent = diag < 0 ? MAGENTA : GREEN;
      const outerSpan = Math.max(1.2, 4.0 * rimScale);
      const outerMid = outerSpan * 0.375;
      const outerHalf = outerSpan * 0.45;
      if (dist <= 0.5 && dist >= -outerSpan) {
        const outerWeight =
          clamp(1 - Math.abs(dist + outerMid) / outerHalf, 0, 1) * 0.82;
        r = r * (1 - outerWeight) + rimAccent[0] * outerWeight;
        g = g * (1 - outerWeight) + rimAccent[1] * outerWeight;
        b = b * (1 - outerWeight) + rimAccent[2] * outerWeight;
      } else if (
        size >= 128 &&
        dist < -7.5 * rimScale &&
        dist >= -10.5 * rimScale
      ) {
        const innerWeight =
          clamp(1 - Math.abs(dist + 9.0 * rimScale) / (1.3 * rimScale), 0, 1) *
          0.3;
        r = r * (1 - innerWeight) + BONE[0] * innerWeight;
        g = g * (1 - innerWeight) + BONE[1] * innerWeight;
        b = b * (1 - innerWeight) + BONE[2] * innerWeight;
      }

      rgba[outIdx] = Math.round(clamp(r, 0, 255));
      rgba[outIdx + 1] = Math.round(clamp(g, 0, 255));
      rgba[outIdx + 2] = Math.round(clamp(b, 0, 255));
      rgba[outIdx + 3] = Math.round(coverage * 255);
    }
  }

  return encodePng(size, size, rgba);
}

function renderMacSquircleIcon(src: DecodedPng): Buffer {
  // Apple HIG macOS squircle: 100px margin around 824x824 body, 185px corner radius
  return renderSquircleIconAtSize(src, 1024, 100 / 1024, 185 / 824);
}

function encodeWindowsIco(src: DecodedPng): Buffer {
  // Multi-resolution PNG-in-ICO container for Windows taskbar, Explorer, and installer
  const sizes = [16, 32, 48, 64, 128, 256] as const;
  const pngFrames = sizes.map((dim) =>
    renderSquircleIconAtSize(src, dim, 0.04, 185 / 824),
  );

  const headerSize = 6;
  const entrySize = 16;
  const directorySize = headerSize + sizes.length * entrySize;
  const totalImageBytes = pngFrames.reduce((acc, buf) => acc + buf.length, 0);
  const ico = Buffer.alloc(directorySize + totalImageBytes);

  // ICONDIR header
  ico.writeUInt16LE(0, 0); // reserved
  ico.writeUInt16LE(1, 2); // type: 1 = ICO
  ico.writeUInt16LE(sizes.length, 4);

  let imageOffset = directorySize;
  for (let i = 0; i < sizes.length; i++) {
    const dim = sizes[i];
    const frame = pngFrames[i];
    const entryOffset = headerSize + i * entrySize;
    ico[entryOffset] = dim === 256 ? 0 : dim; // width (0 represents 256)
    ico[entryOffset + 1] = dim === 256 ? 0 : dim; // height (0 represents 256)
    ico[entryOffset + 2] = 0; // color palette count
    ico[entryOffset + 3] = 0; // reserved
    ico.writeUInt16LE(1, entryOffset + 4); // color planes
    ico.writeUInt16LE(32, entryOffset + 6); // bits per pixel
    ico.writeUInt32LE(frame.length, entryOffset + 8); // image byte size
    ico.writeUInt32LE(imageOffset, entryOffset + 12); // offset from start of file

    frame.copy(ico, imageOffset);
    imageOffset += frame.length;
  }

  return ico;
}

function renderRendererLogo(src: DecodedPng): Buffer {
  // Tight-framed 512x512 emblem for the in-app sidebar header (36x36 CSS box)
  // Uses 2x2 box supersampling for crisp downscaling without macOS Dock padding waste.
  const size = 512;
  const insetRatio = 0.095; // crops outer 9.5% void margin on each side for bold UI presence
  const cropStart = src.width * insetRatio;
  const cropSpan = src.width * (1 - insetRatio * 2);
  const step = cropSpan / size;
  const rgba = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const u = cropStart + (x + (sx + 0.5) * 0.5) * step;
          const v = cropStart + (y + (sy + 0.5) * 0.5) * step;
          const [sr, sg, sb, sa] = sampleRgba(src, u, v);
          rAcc += sr;
          gAcc += sg;
          bAcc += sb;
          aAcc += sa;
        }
      }

      const outIdx = (y * size + x) * 4;
      rgba[outIdx] = Math.round(clamp(rAcc * 0.25, 0, 255));
      rgba[outIdx + 1] = Math.round(clamp(gAcc * 0.25, 0, 255));
      rgba[outIdx + 2] = Math.round(clamp(bAcc * 0.25, 0, 255));
      rgba[outIdx + 3] = Math.round(clamp(aAcc * 0.25, 0, 255));
    }
  }

  return encodePng(size, size, rgba);
}

function buildMacIcns(pngPath: string, icnsPath: string): void {
  const iconsetDir = mkdtempSync(join(tmpdir(), "soulmate-iconset-"));
  const renamedIconset = `${iconsetDir}.iconset`;
  mkdirSync(renamedIconset, { recursive: true });

  try {
    const entries: Array<{ size: number; name: string }> = [
      { size: 16, name: "icon_16x16.png" },
      { size: 32, name: "icon_16x16@2x.png" },
      { size: 32, name: "icon_32x32.png" },
      { size: 64, name: "icon_32x32@2x.png" },
      { size: 128, name: "icon_128x128.png" },
      { size: 256, name: "icon_128x128@2x.png" },
      { size: 256, name: "icon_256x256.png" },
      { size: 512, name: "icon_256x256@2x.png" },
      { size: 512, name: "icon_512x512.png" },
      { size: 1024, name: "icon_512x512@2x.png" },
    ];

    for (const entry of entries) {
      execFileSync("/usr/bin/sips", [
        "-z",
        String(entry.size),
        String(entry.size),
        pngPath,
        "--out",
        join(renamedIconset, entry.name),
      ]);
    }

    execFileSync("/usr/bin/iconutil", [
      "-c",
      "icns",
      renamedIconset,
      "-o",
      icnsPath,
    ]);
  } finally {
    rmSync(iconsetDir, { recursive: true, force: true });
    rmSync(renamedIconset, { recursive: true, force: true });
  }
}

function patchElectronBundle(rootDir: string, icnsPath: string): void {
  const electronDir = join(rootDir, "node_modules", "electron");
  const distDir = join(electronDir, "dist");
  const stockApp = join(distDir, "Electron.app");
  if (!existsSync(stockApp)) return;

  const version = readFileSync(join(distDir, "version"), "utf8").trim();
  const bundleDir = join(".soulmate", version + "-" + process.arch);
  const cacheDir = join(distDir, bundleDir);
  const electronAppDir = join(cacheDir, "soulmate.app");
  if (!existsSync(electronAppDir)) {
    mkdirSync(cacheDir, { recursive: true });
    const staging = mkdtempSync(join(cacheDir, "setup-"));
    try {
      const copy = join(staging, "soulmate.app");
      cpSync(stockApp, copy, {
        recursive: true,
        verbatimSymlinks: true,
        mode: constants.COPYFILE_FICLONE,
      });
      renameSync(copy, electronAppDir);
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }
  const appContents = join(electronAppDir, "Contents");
  const infoPlist = join(appContents, "Info.plist");
  const electronIcns = join(appContents, "Resources", "electron.icns");

  execFileSync("/usr/bin/plutil", [
    "-replace",
    "CFBundleName",
    "-string",
    "soulmate",
    infoPlist,
  ]);
  execFileSync("/usr/bin/plutil", [
    "-replace",
    "CFBundleDisplayName",
    "-string",
    "soulmate",
    infoPlist,
  ]);
  execFileSync("/usr/bin/plutil", [
    "-replace",
    "CFBundleIdentifier",
    "-string",
    "com.soulmate.app.dev",
    infoPlist,
  ]);

  if (existsSync(icnsPath) && existsSync(dirname(electronIcns))) {
    copyFileSync(icnsPath, electronIcns);
  }

  // Electron uses the executable basename to detect development mode. macOS
  // uses the enclosing .app bundle for its Dock and application-switcher name.
  writeFileSync(
    join(electronDir, "path.txt"),
    join(bundleDir, "soulmate.app", "Contents", "MacOS", "Electron"),
  );

  // Bump bundle mtime and re-register with LaunchServices so macOS Dock/Finder drops cached icons
  const now = new Date();
  utimesSync(electronAppDir, now, now);
  const lsregister =
    "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
  if (existsSync(lsregister)) {
    try {
      execFileSync(lsregister, ["-f", electronAppDir], { stdio: "ignore" });
    } catch {
      // Non-fatal in sandboxed or headless CI environments
    }
  }
}

function main(): void {
  const rootDir = resolve(__dirname, "..");
  const buildDir = join(rootDir, "build");
  const rawIconPath = join(buildDir, "icon-raw.png");
  const iconPngPath = join(buildDir, "icon.png");
  const iconIcoPath = join(buildDir, "icon.ico");
  const iconIcnsPath = join(buildDir, "icon.icns");
  const staleBuilderIconCache = join(rootDir, "dist", ".icon-icns");
  const rendererLogoPath = join(
    rootDir,
    "src",
    "renderer",
    "src",
    "assets",
    "logo.png",
  );

  if (!existsSync(rawIconPath)) {
    if (!existsSync(iconPngPath)) {
      throw new Error(`Missing source icon at ${iconPngPath}`);
    }
    copyFileSync(iconPngPath, rawIconPath);
    console.log(`[setup-mac] Backed up raw icon to ${rawIconPath}`);
  }

  const rawPng = decodePng(readFileSync(rawIconPath));
  const roundedPng = renderMacSquircleIcon(rawPng);
  const windowsIco = encodeWindowsIco(rawPng);
  const rendererLogoPng = renderRendererLogo(rawPng);
  writeFileSync(iconPngPath, roundedPng);
  writeFileSync(iconIcoPath, windowsIco);
  writeFileSync(rendererLogoPath, rendererLogoPng);
  if (existsSync(staleBuilderIconCache)) {
    rmSync(staleBuilderIconCache, { recursive: true, force: true });
  }
  console.log(
    `[setup-mac] Generated 1024x1024 icon at ${iconPngPath}, multi-size ICO at ${iconIcoPath}, and 512x512 renderer logo at ${rendererLogoPath}`,
  );

  if (process.platform !== "darwin") {
    console.log(
      "[setup-mac] Non-macOS platform detected; skipping .icns and Electron.app patch.",
    );
    return;
  }

  buildMacIcns(iconPngPath, iconIcnsPath);
  console.log(`[setup-mac] Built ${iconIcnsPath}`);

  patchElectronBundle(rootDir, iconIcnsPath);
  console.log("[setup-mac] Configured soulmate.app for local development.");
}

main();
