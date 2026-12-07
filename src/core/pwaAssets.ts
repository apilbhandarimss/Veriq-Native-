import zlib from "node:zlib";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function blendPixel(
  rgba: Uint8Array,
  idx: number,
  r: number,
  g: number,
  b: number,
  alpha: number
): void {
  const a = Math.max(0, Math.min(1, alpha));
  if (a <= 0) return;
  const inv = 1 - a;
  rgba[idx] = Math.round(rgba[idx] * inv + r * a);
  rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + g * a);
  rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + b * a);
  rgba[idx + 3] = 255;
}

function renderVeriqIconRgba(size: number, maskable: boolean): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  const bgR = 0x13;
  const bgG = 0x15;
  const bgB = 0x19;
  const cardR = 0x1f;
  const cardG = 0x22;
  const cardB = 0x2a;
  const borderR = 0x2e;
  const borderG = 0x33;
  const borderB = 0x40;
  const fgR = 0xe8;
  const fgG = 0xea;
  const fgB = 0xef;
  const accentR = 0x4a;
  const accentG = 0xde;
  const accentB = 0x80;

  const scale = maskable ? 0.64 : 0.82;
  const half = size * 0.5;
  const cardHalf = size * scale * 0.5;
  const cardRadius = size * (maskable ? 0.1 : 0.16);
  const strokeW = size * scale * 0.088;

  const mapX = (nx: number) => half + nx * cardHalf;
  const mapY = (ny: number) => half + ny * cardHalf;

  // 'V' strokes
  const vLeft = { x: mapX(-0.56), y: mapY(-0.32) };
  const vMid = { x: mapX(-0.30), y: mapY(0.28) };
  const vRight = { x: mapX(-0.04), y: mapY(-0.32) };

  // 'q' bowl + stem
  const qCenter = { x: mapX(0.26), y: mapY(0.06) };
  const qRadius = 0.215 * cardHalf;
  const qStemTop = { x: mapX(0.475), y: mapY(-0.14) };
  const qStemBot = { x: mapX(0.475), y: mapY(0.52) };

  // Accent dot top-right of Vq
  const dotX = mapX(0.58);
  const dotY = mapY(-0.36);
  const dotR = size * scale * 0.044;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      rgba[idx] = bgR;
      rgba[idx + 1] = bgG;
      rgba[idx + 2] = bgB;
      rgba[idx + 3] = 255;

      if (!maskable) {
        const dx = Math.max(0, Math.abs(x + 0.5 - half) - (cardHalf - cardRadius));
        const dy = Math.max(0, Math.abs(y + 0.5 - half) - (cardHalf - cardRadius));
        const dCard = Math.hypot(dx, dy) - cardRadius;
        if (dCard < 1.5) {
          const fillAlpha = Math.max(0, Math.min(1, 0.75 - dCard));
          blendPixel(rgba, idx, cardR, cardG, cardB, fillAlpha);
          if (Math.abs(dCard) < 1.8) {
            const borderAlpha = Math.max(0, Math.min(1, 1.5 - Math.abs(dCard)));
            blendPixel(rgba, idx, borderR, borderG, borderB, borderAlpha);
          }
        }
      }

      const px = x + 0.5;
      const py = y + 0.5;

      // 'V'
      const dV1 = distToSegment(px, py, vLeft.x, vLeft.y, vMid.x, vMid.y);
      const dV2 = distToSegment(px, py, vMid.x, vMid.y, vRight.x, vRight.y);

      // 'q' circle + stem
      const dQRing = Math.abs(Math.hypot(px - qCenter.x, py - qCenter.y) - qRadius);
      const dQStem = distToSegment(px, py, qStemTop.x, qStemTop.y, qStemBot.x, qStemBot.y);

      const dGlyph = Math.min(dV1, dV2, dQRing, dQStem) - strokeW * 0.5;
      if (dGlyph < 1.35) {
        const a = Math.max(0, Math.min(1, 0.85 - dGlyph));
        blendPixel(rgba, idx, fgR, fgG, fgB, a);
      }

      const dDot = Math.hypot(px - dotX, py - dotY) - dotR;
      if (dDot < 1.35) {
        const a = Math.max(0, Math.min(1, 0.85 - dDot));
        blendPixel(rgba, idx, accentR, accentG, accentB, a);
      }
    }
  }

  return rgba;
}

function renderVeriqIconPng(size: number, maskable: boolean): Buffer {
  return encodeRgbaPng(size, size, renderVeriqIconRgba(size, maskable));
}

function buildBmpDibEntry(size: number): Buffer {
  const rgba = renderVeriqIconRgba(size, false);
  const headerSize = 40;
  const xorSize = size * size * 4;
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andSize = andRowBytes * size;
  const buf = Buffer.alloc(headerSize + xorSize + andSize);

  buf.writeUInt32LE(headerSize, 0);
  buf.writeInt32LE(size, 4);
  buf.writeInt32LE(size * 2, 8);
  buf.writeUInt16LE(1, 12);
  buf.writeUInt16LE(32, 14);
  buf.writeUInt32LE(0, 16);
  buf.writeUInt32LE(xorSize, 20);

  // Bottom-up BGRA rows
  let outOffset = headerSize;
  for (let y = size - 1; y >= 0; y--) {
    for (let x = 0; x < size; x++) {
      const srcIdx = (y * size + x) * 4;
      buf[outOffset++] = rgba[srcIdx + 2]; // B
      buf[outOffset++] = rgba[srcIdx + 1]; // G
      buf[outOffset++] = rgba[srcIdx];     // R
      buf[outOffset++] = rgba[srcIdx + 3]; // A
    }
  }
  return buf;
}

export function getVeriqIcoBuffer(): Buffer {
  const entries: Array<{ width: number; height: number; data: Buffer }> = [
    { width: 16, height: 16, data: buildBmpDibEntry(16) },
    { width: 32, height: 32, data: buildBmpDibEntry(32) },
    { width: 48, height: 48, data: buildBmpDibEntry(48) },
    { width: 64, height: 64, data: buildBmpDibEntry(64) },
    { width: 256, height: 256, data: renderVeriqIconPng(256, false) },
  ];

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dir = Buffer.alloc(entries.length * 16);
  let offset = 6 + dir.length;

  entries.forEach((entry, idx) => {
    const pos = idx * 16;
    dir[pos] = entry.width >= 256 ? 0 : entry.width;
    dir[pos + 1] = entry.height >= 256 ? 0 : entry.height;
    dir[pos + 2] = 0;
    dir[pos + 3] = 0;
    dir.writeUInt16LE(1, pos + 4);
    dir.writeUInt16LE(32, pos + 6);
    dir.writeUInt32LE(entry.data.length, pos + 8);
    dir.writeUInt32LE(offset, pos + 12);
    offset += entry.data.length;
  });

  return Buffer.concat([header, dir, ...entries.map((e) => e.data)]);
}

export function getVeriqIcnsBuffer(): Buffer {
  const iconEntries: Array<{ type: string; size: number }> = [
    { type: "icp6", size: 64 },
    { type: "ic07", size: 128 },
    { type: "ic08", size: 256 },
    { type: "ic09", size: 512 },
    { type: "ic10", size: 1024 },
  ];

  const chunks = iconEntries.map(({ type, size }) => {
    const png = renderVeriqIconPng(size, false);
    const chunkHeader = Buffer.alloc(8);
    chunkHeader.write(type, 0, 4, "ascii");
    chunkHeader.writeUInt32BE(8 + png.length, 4);
    return Buffer.concat([chunkHeader, png]);
  });

  const body = Buffer.concat(chunks);
  const fileHeader = Buffer.alloc(8);
  fileHeader.write("icns", 0, 4, "ascii");
  fileHeader.writeUInt32BE(8 + body.length, 4);
  return Buffer.concat([fileHeader, body]);
}

const cachedAssets = {
  icon192: null as Buffer | null,
  icon512: null as Buffer | null,
  iconMaskable512: null as Buffer | null,
  appleTouch180: null as Buffer | null,
};

export function getPwaPngIcon(kind: "192" | "512" | "maskable512" | "apple180"): Buffer {
  if (kind === "192") {
    if (!cachedAssets.icon192) cachedAssets.icon192 = renderVeriqIconPng(192, false);
    return cachedAssets.icon192;
  }
  if (kind === "512") {
    if (!cachedAssets.icon512) cachedAssets.icon512 = renderVeriqIconPng(512, false);
    return cachedAssets.icon512;
  }
  if (kind === "maskable512") {
    if (!cachedAssets.iconMaskable512) cachedAssets.iconMaskable512 = renderVeriqIconPng(512, true);
    return cachedAssets.iconMaskable512;
  }
  if (!cachedAssets.appleTouch180) cachedAssets.appleTouch180 = renderVeriqIconPng(180, false);
  return cachedAssets.appleTouch180;
}

export const PWA_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#131519"/>
  <rect x="44" y="44" width="424" height="424" rx="72" fill="#1f222a" stroke="#2e3340" stroke-width="6"/>
  <path d="M137 188 L192 315 L248 188" fill="none" stroke="#e8eaef" stroke-width="36" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="311" cy="269" r="46" fill="none" stroke="#e8eaef" stroke-width="36"/>
  <line x1="357" y1="226" x2="357" y2="366" stroke="#e8eaef" stroke-width="36" stroke-linecap="round"/>
  <circle cx="379" cy="180" r="19" fill="#4ade80"/>
</svg>
`;

export const PWA_MANIFEST_JSON = JSON.stringify(
  {
    id: "/",
    name: "Veriq IDE — Code Editor & Review",
    short_name: "Veriq",
    description: "Code Quality, Memory Leak, and Security Review IDE",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#131519",
    theme_color: "#131519",
    categories: ["developer", "productivity", "utilities"],
    icons: [
      {
        src: "/pwa-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  },
  null,
  2
);

export const PWA_SERVICE_WORKER_JS = `const CACHE_NAME = 'veriq-ide-v3';
const PRECACHE_URLS = [
  '/veriq.css',
  '/monaco/vs/editor/editor.main.css',
  '/monaco/vs/loader.js',
  '/monaco/vs/editor/editor.main.js',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate' || url.pathname === '/') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/').then((cached) => cached || new Response('Offline — reconnect to load Veriq IDE.', { status: 503, headers: { 'Content-Type': 'text/plain' } })))
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith('/monaco/vs/') ||
    PRECACHE_URLS.includes(url.pathname) ||
    url.pathname === '/pwa-maskable-512x512.png';

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
  }
});
`;
