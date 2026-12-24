export type CookieJar = Map<string, string>;

function addEntry(jar: CookieJar, nameRaw: string, valueRaw: string): void {
  let name = nameRaw.trim();
  let value = valueRaw.trim();
  if (!name) return;
  if (name.startsWith("#HttpOnly_")) name = name.slice("#HttpOnly_".length);
  if (!name || /[\s=;]/.test(name)) return;
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      value = value.slice(1, -1);
    }
  }
  jar.set(name, value);
}

function parsePairToken(jar: CookieJar, token: string): void {
  let part = token.trim();
  if (!part) return;
  if (/^cookie\s*:/i.test(part)) part = part.slice(part.indexOf(":") + 1).trim();
  if (!part || part.startsWith("//") || part.startsWith("-")) return;
  if (part.startsWith("#") && !part.startsWith("#HttpOnly_")) return;
  if (part.includes("\t")) {
    const cells = part.split("\t").map((cell) => cell.trim());
    const name = cells[0] ?? "";
    if (name && !name.includes("=") && cells.length >= 2) {
      addEntry(jar, name, cells[1] ?? "");
      return;
    }
  }
  const eq = part.indexOf("=");
  if (eq <= 0) return;
  addEntry(jar, part.slice(0, eq), part.slice(eq + 1));
}

function addPairsText(jar: CookieJar, text: string): void {
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^cookie\s*:/i.test(line)) {
      const rest = line.slice(line.indexOf(":") + 1).trim();
      for (const token of rest.split(/;\s*/)) parsePairToken(jar, token);
      continue;
    }
    if (/^[A-Za-z0-9_.-]+\s*:\s/.test(line)) continue;
    for (const token of line.split(/;\s*/)) parsePairToken(jar, token);
  }
}

function parseNetscape(jar: CookieJar, text: string): boolean {
  let matched = false;
  for (const rawLine of text.split("\n")) {
    let line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
      else continue;
    }
    const cells = line.split("\t");
    if (cells.length < 7) continue;
    const name = cells[5]?.trim() ?? "";
    const value = cells[6]?.trim() ?? "";
    if (!name) continue;
    addEntry(jar, name, value);
    matched = true;
  }
  return matched;
}

function tryJson(jar: CookieJar, text: string): boolean {
  let t = text.trim();
  if (t.startsWith('"') && t.endsWith('"')) {
    try {
      const inner = JSON.parse(t) as unknown;
      if (typeof inner !== "string") return false;
      t = inner.trim();
    } catch {
      return false;
    }
  }
  if (t.includes('\\"')) t = t.replace(/\\"/g, '"');
  if (!t.startsWith("[") && !t.startsWith("{")) return false;
  try {
    const data = JSON.parse(t) as unknown;
    if (Array.isArray(data)) {
      let matched = false;
      for (const entry of data) {
        if (typeof entry === "string") {
          const eq = entry.indexOf("=");
          if (eq > 0) {
            addEntry(jar, entry.slice(0, eq), entry.slice(eq + 1));
            matched = true;
          }
          continue;
        }
        if (entry && typeof entry === "object") {
          const record = entry as Record<string, unknown>;
          const name = record.name ?? record.key ?? record.Name;
          const value = record.value ?? record.Value;
          if (
            typeof name === "string" &&
            name &&
            (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
          ) {
            addEntry(jar, name, String(value));
            matched = true;
          }
        }
      }
      return matched || jar.size > 0;
    }
    if (data && typeof data === "object") {
      const record = data as Record<string, unknown>;
      if (Array.isArray(record.cookies)) {
        return tryJson(jar, JSON.stringify(record.cookies));
      }
      if (
        typeof record.name === "string" &&
        (typeof record.value === "string" || typeof record.value === "number")
      ) {
        addEntry(jar, record.name, String(record.value));
        return true;
      }
      let matched = false;
      for (const [name, value] of Object.entries(record)) {
        if (typeof value === "string" || typeof value === "number") {
          addEntry(jar, name, String(value));
          matched = true;
        }
      }
      return matched;
    }
    return false;
  } catch {
    // tolerate truncated JSON below
  }
  const nameValuePattern =
    /"name"\s*:\s*"((?:[^"\\]|\\.)*)"[\s\S]*?"value"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let matched = false;
  for (const match of t.matchAll(nameValuePattern)) {
    try {
      const name = JSON.parse(`"${match[1]}"`) as string;
      const value = JSON.parse(`"${match[2]}"`) as string;
      if (name) {
        jar.set(name, value);
        matched = true;
      }
    } catch {
      void 0;
    }
  }
  if (matched) return true;
  const keyValuePattern = /"([A-Za-z0-9_.\-]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  for (const match of t.matchAll(keyValuePattern)) {
    const name = match[1] ?? "";
    if (!name || name === "name" || name === "value") continue;
    try {
      const value = JSON.parse(`"${match[2]}"`) as string;
      jar.set(name, value);
      matched = true;
    } catch {
      void 0;
    }
  }
  return matched;
}

function parseCurl(jar: CookieJar, text: string): boolean {
  if (!/(?:^|\s)(?:-b|--cookie|-H|--header)\s/i.test(text)) return false;
  let found = false;
  const push = (value: string): void => {
    const before = jar.size;
    const cleaned = value.replace(/\\'/g, "'").replace(/\\"/g, '"');
    addPairsText(jar, cleaned);
    if (jar.size > before) found = true;
  };
  for (const match of text.matchAll(/(?:^|\s)(?:-b|--cookie)\s+(['"])([\s\S]*?)\1/g)) {
    push(match[2] ?? "");
  }
  for (const match of text.matchAll(/(?:^|\s)(?:-H|--header)\s+(['"])([^'"]*?cookie\s*:[^'"]*)\1/gi)) {
    const header = match[2] ?? "";
    push(header.slice(header.indexOf(":") + 1));
  }
  for (const match of text.matchAll(/(?:^|\s)(?:-b|--cookie)\s+([^\s'"]+)/g)) {
    push(match[1] ?? "");
  }
  return found;
}

export function parseCookies(raw: string): CookieJar {
  const jar: CookieJar = new Map();
  if (!raw) return jar;
  const text = raw.replace(/^\uFEFF/, "").replace(/\r/g, "").trim();
  if (!text) return jar;

  const curlJar: CookieJar = new Map();
  if (parseCurl(curlJar, text)) return curlJar;

  const jsonJar: CookieJar = new Map();
  if (tryJson(jsonJar, text) && jsonJar.size > 0) return jsonJar;

  const netscapeJar: CookieJar = new Map();
  if (parseNetscape(netscapeJar, text)) return netscapeJar;

  addPairsText(jar, text);
  return jar;
}

export function jarToCookieHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}