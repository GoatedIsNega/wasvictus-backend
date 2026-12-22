export type ProxyProtocol = "http" | "https" | "socks5" | "socks4";

export type ParsedProxy = {
  readonly protocol: ProxyProtocol;
  readonly host: string;
  readonly port: number;
  readonly username?: string;
  readonly password?: string;
  readonly url: string;
  readonly hostPort: string;
};

export type ProxyValidationResult =
  | { readonly ok: true; readonly proxy: ParsedProxy }
  | { readonly ok: false; readonly error: string };

const protocols: readonly ProxyProtocol[] = ["http", "https", "socks5", "socks4"];

const schemeAliases: Readonly<Record<string, ProxyProtocol>> = {
  http: "http",
  https: "https",
  socks: "socks5",
  socks5: "socks5",
  socks5h: "socks5",
  socks4: "socks4",
  socks4a: "socks4",
};

function isValidPort(value: string): boolean {
  if (!/^\d+$/.test(value)) {
    return false;
  }
  const port = Number(value);
  return port >= 1 && port <= 65535;
}

function isValidHost(host: string): boolean {
  if (!host) {
    return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return host.split(".").every((octet) => Number(octet) >= 0 && Number(octet) <= 255);
  }
  if (host.includes(":")) {
    return /^[0-9a-fA-F:.]+$/.test(host) && host.length >= 2 && host.includes(":") && !host.endsWith(":") && !host.endsWith("::");
  }
  return /^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(host) && host.length <= 253;
}

function buildProxy(
  protocol: ProxyProtocol,
  host: string,
  port: number,
  username?: string,
  password?: string,
): ParsedProxy {
  const auth =
    username !== undefined
      ? `${encodeURIComponent(username)}${password !== undefined ? `:${encodeURIComponent(password)}` : ""}@`
      : "";
  const hostForUrl = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  return {
    protocol,
    host,
    port,
    username,
    password,
    url: `${protocol}://${auth}${hostForUrl}:${port}`,
    hostPort: `${hostForUrl}:${port}`,
  };
}

function stripBrackets(host: string): string {
  return host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
}

function parseHostPort(raw: string): { host: string; port: string; username?: string; password?: string } | undefined {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    const match = /^\[([^\]]+)\]:(\d+)(?::([^:]*):([^:]*))?$/.exec(trimmed);
    if (!match) return undefined;
    return {
      host: match[1] as string,
      port: match[2] as string,
      username: match[3],
      password: match[4],
    };
  }
  const parts = trimmed.split(":");
  if (parts.length === 2) return { host: parts[0] as string, port: parts[1] as string };
  if (parts.length === 4) {
    return {
      host: parts[0] as string,
      port: parts[1] as string,
      username: parts[2],
      password: parts[3],
    };
  }
  return undefined;
}

function decodeCredential(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseUrlForm(input: string): ProxyValidationResult {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([\s\S]+)$/.exec(input);
  if (!match) {
    return { ok: false, error: "Invalid proxy url" };
  }
  const scheme = (match[1] as string).toLowerCase();
  const protocol = schemeAliases[scheme];
  if (!protocol || !protocols.includes(protocol)) {
    return { ok: false, error: "Invalid proxy protocol" };
  }
  let rest = (match[2] as string).trim().replace(/\/+$/, "");
  if (!rest) {
    return { ok: false, error: "Invalid proxy url" };
  }

  let username: string | undefined;
  let password: string | undefined;
  const atIndex = rest.lastIndexOf("@");
  if (atIndex >= 0) {
    const credentials = rest.slice(0, atIndex);
    rest = rest.slice(atIndex + 1);
    if (!credentials) {
      return { ok: false, error: "Invalid proxy username" };
    }
    const separator = credentials.indexOf(":");
    username = decodeCredential(
      separator === -1 ? credentials : credentials.slice(0, separator),
    );
    password =
      separator === -1 ? undefined : decodeCredential(credentials.slice(separator + 1));
  }

  const hostPort = parseHostPort(rest);
  if (!hostPort) {
    return { ok: false, error: "Invalid proxy, missing host or port" };
  }
  const host = stripBrackets(hostPort.host);
  if (!isValidHost(host) || !isValidPort(hostPort.port)) {
    return { ok: false, error: "Invalid proxy host or port" };
  }
  if (username === undefined && hostPort.username) {
    username = hostPort.username;
    password = hostPort.password || undefined;
  }
  return {
    ok: true,
    proxy: buildProxy(protocol, host, Number(hostPort.port), username, password),
  };
}

function parseBareForm(input: string): ProxyValidationResult {
  const normalized = input.replace(/\|/g, ":").replace(/;/g, ":").trim();
  if (!normalized) {
    return { ok: false, error: "Invalid proxy" };
  }

  let username: string | undefined;
  let password: string | undefined;
  let rest = normalized;

  const atIndex = rest.lastIndexOf("@");
  if (atIndex >= 0) {
    const credentials = rest.slice(0, atIndex);
    rest = rest.slice(atIndex + 1);
    if (!credentials) {
      return { ok: false, error: "Invalid proxy username" };
    }
    const separator = credentials.indexOf(":");
    username = separator === -1 ? credentials : credentials.slice(0, separator);
    password = separator === -1 ? undefined : credentials.slice(separator + 1);
  }

  if (rest.startsWith("[")) {
    const hostPort = parseHostPort(rest);
    if (!hostPort) {
      return { ok: false, error: "Invalid proxy format" };
    }
    const host = stripBrackets(hostPort.host);
    if (!isValidHost(host) || !isValidPort(hostPort.port)) {
      return { ok: false, error: "Invalid proxy host or port" };
    }
    if (username === undefined && hostPort.username) {
      username = hostPort.username;
      password = hostPort.password || undefined;
    }
    if (username !== undefined && !username) {
      return { ok: false, error: "Invalid proxy username" };
    }
    return {
      ok: true,
      proxy: buildProxy("http", host, Number(hostPort.port), username, password || undefined),
    };
  }

  const parts = rest.split(":");
  if (parts.length === 2) {
    const [host = "", port = ""] = parts;
    if (!isValidHost(host) || !isValidPort(port)) {
      return { ok: false, error: "Invalid proxy host or port" };
    }
    if (username !== undefined && !username) {
      return { ok: false, error: "Invalid proxy username" };
    }
    return {
      ok: true,
      proxy: buildProxy("http", host, Number(port), username, password || undefined),
    };
  }
  if (parts.length === 4) {
    const [host = "", port = ""] = parts;
    if (!isValidHost(host) || !isValidPort(port)) {
      return { ok: false, error: "Invalid proxy host or port" };
    }
    if (username === undefined) {
      username = parts[2] || undefined;
      password = parts[3] || undefined;
    }
    if (!username) {
      return { ok: false, error: "Invalid proxy username" };
    }
    return {
      ok: true,
      proxy: buildProxy("http", host, Number(port), username, password || undefined),
    };
  }
  return { ok: false, error: "Invalid proxy format" };
}

export function parseProxy(input: string | undefined): ProxyValidationResult | undefined {
  if (input === undefined) {
    return undefined;
  }
  const trimmed = input.trim().replace(/^['"]+|['"]+$/g, "");
  if (!trimmed) {
    return { ok: false, error: "Invalid proxy" };
  }

  if (trimmed.includes("://")) {
    return parseUrlForm(trimmed);
  }
  return parseBareForm(trimmed);
}

export function isValidProxy(input: string | undefined): boolean {
  const result = parseProxy(input);
  return result === undefined || result.ok;
}

export function validateProxy(input: string | undefined): ProxyValidationResult | undefined {
  return parseProxy(input);
}
