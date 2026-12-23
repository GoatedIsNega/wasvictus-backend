const userAgents: readonly (readonly [string, string, string])[] = [
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36", "145", "Windows"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36", "144", "Windows"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36", "145", "macOS"],
  ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36", "145", "Linux"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", "143", "Windows"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36", "144", "macOS"],
];

const screenResolutions: readonly (readonly [number, number, number])[] = [
  [1920, 1080, 24],
  [2560, 1440, 24],
  [1366, 768, 24],
  [1536, 864, 24],
  [1440, 900, 24],
  [1680, 1050, 24],
  [2560, 1080, 24],
  [3440, 1440, 24],
  [1920, 1200, 24],
  [3840, 2160, 30],
  [1280, 720, 24],
  [1600, 900, 24],
];

const webglRenderers: readonly (readonly [string, string])[] = [
  ["ANGLE (NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)", "Google Inc. (NVIDIA)"],
  ["ANGLE (NVIDIA GeForce GTX 1660 SUPER Direct3D11 vs_5_0 ps_5_0)", "Google Inc. (NVIDIA)"],
  ["ANGLE (Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0)", "Google Inc. (Intel)"],
  ["ANGLE (AMD Radeon RX 580 Direct3D11 vs_5_0 ps_5_0)", "Google Inc. (AMD)"],
  ["ANGLE (NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0)", "Google Inc. (NVIDIA)"],
  ["ANGLE (Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0)", "Google Inc. (Intel)"],
  ["ANGLE (AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0)", "Google Inc. (AMD)"],
  ["Apple GPU", "Apple Inc."],
];

const fontSets: readonly (readonly string[])[] = [
  ["Arial", "Arial Black", "Calibri", "Cambria", "Comic Sans MS", "Consolas", "Courier New", "Georgia", "Helvetica", "Impact", "Lucida Console", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana"],
  ["Arial", "Arial Black", "Book Antiqua", "Calibri", "Cambria", "Century Gothic", "Comic Sans MS", "Consolas", "Courier New", "Franklin Gothic Medium", "Georgia", "Impact", "Lucida Sans Unicode", "Palatino Linotype", "Segoe UI", "Tahoma", "Times New Roman", "Verdana"],
  ["Arial", "Calibri", "Cambria", "Consolas", "Courier New", "Georgia", "Helvetica Neue", "Lucida Grande", "Menlo", "Monaco", "Segoe UI", "Times New Roman", "Trebuchet MS", "Verdana"],
];

const languageSets: readonly (readonly string[])[] = [
  ["en-US", "en"],
  ["en-US", "en", "es"],
  ["en-GB", "en"],
  ["en-US", "en", "fr"],
  ["en-US", "en", "de"],
];

const timezoneOffsets: readonly number[] = [-330, -300, -360, -420, -480, -60, 0, 60, 120, -240];

const pluginSets: readonly (readonly string[])[] = [
  ["PDF Viewer", "Chrome PDF Viewer", "Chromium PDF Viewer", "Microsoft Edge PDF Viewer", "WebKit built-in PDF"],
  ["PDF Viewer", "Chrome PDF Viewer", "Chromium PDF Viewer"],
  ["PDF Viewer", "Chrome PDF Viewer", "Chromium PDF Viewer", "Microsoft Edge PDF Viewer"],
];

const timezoneNames: Readonly<Record<number, string>> = {
  [-330]: "Asia/Kolkata",
  [-300]: "America/New_York",
  [-360]: "America/Chicago",
  [-420]: "America/Denver",
  [-480]: "America/Los_Angeles",
  [-60]: "Europe/Paris",
  0: "Europe/London",
  60: "Europe/Berlin",
  120: "Europe/Helsinki",
  [-240]: "America/Halifax",
};

const idAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export type Fingerprint = {
  readonly userAgent: string;
  readonly chromeVersion: string;
  readonly osPlatform: string;
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly colorDepth: number;
  readonly webglRenderer: string;
  readonly webglVendor: string;
  readonly fonts: readonly string[];
  readonly languages: readonly string[];
  readonly timezoneOffset: number;
  readonly plugins: readonly string[];
  readonly hardwareConcurrency: number;
  readonly deviceMemory: number;
  readonly canvasHash: string;
  readonly webglHash: string;
  readonly audioHash: string;
  readonly deviceId: string;
  readonly sessionStart: number;
  readonly fingerprintHash: string;
  readonly rtcLocal: string;
};

function pick<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)] as T;
}

function hash(algorithm: "md5" | "sha1" | "sha256", value: string): string {
  return new Bun.CryptoHasher(algorithm).update(value).digest("hex");
}

export function randomId(length = 14): string {
  let result = "";
  for (let index = 0; index < length; index += 1) {
    result += idAlphabet[Math.floor(Math.random() * idAlphabet.length)];
  }
  return result;
}

const emailDomains: readonly string[] = [
  "gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "protonmail.com",
];

export function randomEmail(): string {
  const local = randomId(12).toLowerCase().replace(/[^a-z0-9]/g, "") || "user";
  const domain = pick(emailDomains);
  return `${local}${Math.floor(Math.random() * 9000 + 1000)}@${domain}`;
}

export function createFingerprint(): Fingerprint {
  const [userAgent, chromeVersion, osPlatform] = pick(userAgents);
  const [screenWidth, screenHeight, colorDepth] = pick(screenResolutions);
  const [webglRenderer, webglVendor] = pick(webglRenderers);
  const fonts = pick(fontSets);
  const languages = pick(languageSets);
  const timezoneOffset = pick(timezoneOffsets);
  const plugins = pick(pluginSets);
  const hardwareConcurrency = pick([4, 6, 8, 12, 16]);
  const deviceMemory = pick([4, 8, 16, 32]);
  const canvasHash = hash("md5", `${webglRenderer}${fonts.join("")}${Math.random()}`);
  const webglHash = hash("sha256", `${webglRenderer}${screenWidth}${Math.random()}`).slice(0, 32);
  const audioHash = hash("md5", `audio_${hardwareConcurrency}_${Math.random()}`).slice(0, 16);
  const timestamp = Date.now();
  const random = Math.floor(10000000 + Math.random() * 89999999);
  const seed = hash("md5", `${timestamp}${Math.random()}`);
  const deviceId = `1.${seed}.${timestamp}.${random}`;
  const raw = `${userAgent}${screenWidth}${screenHeight}${colorDepth}${webglRenderer}${canvasHash}${audioHash}${fonts.join("")}${languages.join("")}${timezoneOffset}${hardwareConcurrency}${deviceMemory}`;
  const fingerprintHash = hash("sha1", raw);
  const rtcLocal = `192.168.${Math.floor(Math.random() * 6)}.${Math.floor(2 + Math.random() * 252)}`;

  return {
    userAgent,
    chromeVersion,
    osPlatform,
    screenWidth,
    screenHeight,
    colorDepth,
    webglRenderer,
    webglVendor,
    fonts,
    languages,
    timezoneOffset,
    plugins,
    hardwareConcurrency,
    deviceMemory,
    canvasHash,
    webglHash,
    audioHash,
    deviceId,
    sessionStart: timestamp,
    fingerprintHash,
    rtcLocal,
  };
}

export function timezoneName(fingerprint: Fingerprint): string {
  return timezoneNames[fingerprint.timezoneOffset] ?? "UTC";
}

export function fingerprintHashToken(fingerprint: Fingerprint): string {
  return hash(
    "sha1",
    `${fingerprint.fingerprintHash}${fingerprint.deviceId}${Math.floor(1000 + Math.random() * 9000)}`,
  );
}

export function riskToken(fingerprint: Fingerprint, sessionId: string): string {
  const timestamp = Date.now();
  const sardine = {
    name: "sardine",
    metadata: {
      session_id: sessionId,
      device_id: fingerprint.deviceId,
      fingerprint: fingerprint.fingerprintHash,
      timestamp,
      session_start: fingerprint.sessionStart,
      page_loads: Math.floor(1 + Math.random() * 4),
      interactions: Math.floor(5 + Math.random() * 21),
      screen_resolution: `${fingerprint.screenWidth}x${fingerprint.screenHeight}`,
      color_depth: fingerprint.colorDepth,
      timezone_offset: fingerprint.timezoneOffset,
      languages: fingerprint.languages,
      hardware_concurrency: fingerprint.hardwareConcurrency,
      device_memory: fingerprint.deviceMemory,
      webgl_renderer: fingerprint.webglRenderer,
      canvas_hash: fingerprint.canvasHash,
      audio_hash: fingerprint.audioHash,
      fonts_count: fingerprint.fonts.length,
      plugins_count: fingerprint.plugins.length,
      touch_support: false,
      rtc_local_ip: fingerprint.rtcLocal,
    },
  };
  return Buffer.from(JSON.stringify([sardine])).toString("base64");
}

export function userFingerprintCookie(fingerprint: Fingerprint): string {
  const raw = JSON.stringify({
    fp: fingerprint.fingerprintHash,
    tz: fingerprint.timezoneOffset,
    sc: `${fingerprint.screenWidth}x${fingerprint.screenHeight}`,
    cd: fingerprint.colorDepth,
    hc: fingerprint.hardwareConcurrency,
    dm: fingerprint.deviceMemory,
    wg: fingerprint.webglHash.slice(0, 16),
    cv: fingerprint.canvasHash.slice(0, 16),
    au: fingerprint.audioHash.slice(0, 8),
    fc: fingerprint.fonts.length,
    pc: fingerprint.plugins.length,
    la: fingerprint.languages.join(","),
  });
  return Buffer.from(raw).toString("base64");
}
