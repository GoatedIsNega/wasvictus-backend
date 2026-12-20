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
    return host.length > 2 && !host.startsWith(":") && !host.endsWith(":");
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
    hostPort: `${host}:${port}`,
  };
}

function parseUrlForm(input: string): ProxyValidationResult {
  try {
    const url = new URL(input);
    const protocol = url.protocol.replace(":", "").toLowerCase() as ProxyProtocol;
    if (!protocols.includes(protocol)) {
      return { ok: false, error: "Invalid proxy protocol" };
    }
    if (!url.hostname || !url.port) {
      return { ok: false, error: "Invalid proxy, missing host or port" };
    }
    if (!isValidPort(url.port) || !isValidHost(url.hostname)) {
      return { ok: false, error: "Invalid proxy host or port" };
    }
    const username = url.username ? decodeURIComponent(url.username) : undefined;
    const password = url.password ? decodeURIComponent(url.password) : undefined;
    return {
      ok: true,
      proxy: buildProxy(protocol, url.hostname, Number(url.port), username, password),
    };
  } catch {
    return { ok: false, error: "Invalid proxy url" };
  }
}

function parseColonForm(input: string, protocol: ProxyProtocol): ProxyValidationResult {
  const parts = input.split(":");
  if (parts.length === 2) {
    const [host = "", port = ""] = parts;
    if (!isValidHost(host) || !isValidPort(port)) {
      return { ok: false, error: "Invalid proxy host or port" };
    }
    return { ok: true, proxy: buildProxy(protocol, host, Number(port)) };
  }
  if (parts.length === 4) {
    const [host = "", port = "", username = "", password = ""] = parts;
    if (!isValidHost(host) || !isValidPort(port)) {
      return { ok: false, error: "Invalid proxy host or port" };
    }
    if (!username) {
      return { ok: false, error: "Invalid proxy username" };
    }
    return { ok: true, proxy: buildProxy(protocol, host, Number(port), username, password || undefined) };
  }
  return { ok: false, error: "Invalid proxy format" };
}

function parseAtForm(input: string, protocol: ProxyProtocol): ProxyValidationResult {
  const atIndex = input.lastIndexOf("@");
  const credentials = input.slice(0, atIndex);
  const hostPort = input.slice(atIndex + 1);
  const separatorIndex = credentials.indexOf(":");
  const username = separatorIndex === -1 ? credentials : credentials.slice(0, separatorIndex);
  const password = separatorIndex === -1 ? undefined : credentials.slice(separatorIndex + 1);
  const hostPortParts = hostPort.split(":");
  if (hostPortParts.length !== 2) {
    return { ok: false, error: "Invalid proxy format" };
  }
  const [host = "", port = ""] = hostPortParts;
  if (!isValidHost(host) || !isValidPort(port)) {
    return { ok: false, error: "Invalid proxy host or port" };
  }
  if (!username) {
    return { ok: false, error: "Invalid proxy username" };
  }
  return {
    ok: true,
    proxy: buildProxy(protocol, host, Number(port), username, password || undefined),
  };
}

export function parseProxy(input: string | undefined): ProxyValidationResult | undefined {
  if (input === undefined) {
    return undefined;
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: "Invalid proxy" };
  }

  if (trimmed.includes("://")) {
    return parseUrlForm(trimmed);
  }

  let protocol: ProxyProtocol = "http";
  let rest = trimmed;
  const protocolMatch = /^(https?|socks5|socks4):\/\//i.exec(trimmed);
  if (protocolMatch) {
    protocol = protocolMatch[1]?.toLowerCase() as ProxyProtocol;
    rest = trimmed.slice(protocolMatch[0].length);
  }

  if (rest.includes("@")) {
    return parseAtForm(rest, protocol);
  }

  return parseColonForm(rest, protocol);
}

export function isValidProxy(input: string | undefined): boolean {
  const result = parseProxy(input);
  return result === undefined || result.ok;
}

export function validateProxy(input: string | undefined): ProxyValidationResult | undefined {
  return parseProxy(input);
}
