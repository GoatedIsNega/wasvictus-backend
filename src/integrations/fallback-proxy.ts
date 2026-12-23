import { parseProxy } from "@/models/proxy";
import type { ParsedProxy } from "@/models/proxy";

export type FallbackProxyPool = {
  readonly pick: () => ParsedProxy | undefined;
  readonly markFailed: (proxy: ParsedProxy) => void;
  readonly markSuccess: (proxy: ParsedProxy) => void;
};

const rawProxies: readonly string[] = [
  "142.111.245.107:5974:ogejcoyb:sjqdjxdtncbk",
  "191.101.188.187:6941:ogejcoyb:sjqdjxdtncbk",
  "45.91.167.254:6813:ogejcoyb:sjqdjxdtncbk",
  "82.108.66.109:5748:ogejcoyb:sjqdjxdtncbk",
  "191.101.174.58:6106:ogejcoyb:sjqdjxdtncbk",
  "166.88.83.245:6902:ogejcoyb:sjqdjxdtncbk",
  "213.169.230.216:5857:ogejcoyb:sjqdjxdtncbk",
  "184.174.30.85:5754:ogejcoyb:sjqdjxdtncbk",
  "191.101.41.20:6092:ogejcoyb:sjqdjxdtncbk",
  "64.137.75.125:6045:ogejcoyb:sjqdjxdtncbk",
  "185.101.130.166:5726:ogejcoyb:sjqdjxdtncbk",
  "198.37.121.110:6530:ogejcoyb:sjqdjxdtncbk",
  "37.44.218.167:5850:ogejcoyb:sjqdjxdtncbk",
  "45.43.65.122:6636:ogejcoyb:sjqdjxdtncbk",
  "142.147.240.51:6573:ogejcoyb:sjqdjxdtncbk",
  "149.57.85.33:6001:ogejcoyb:sjqdjxdtncbk",
  "171.22.251.30:5560:ogejcoyb:sjqdjxdtncbk",
  "64.137.92.103:6302:ogejcoyb:sjqdjxdtncbk",
  "142.111.104.54:6064:ogejcoyb:sjqdjxdtncbk",
  "45.87.51.208:6768:ogejcoyb:sjqdjxdtncbk",
  "147.136.85.206:6122:ogejcoyb:sjqdjxdtncbk",
  "31.59.11.83:6153:ogejcoyb:sjqdjxdtncbk",
  "46.203.52.3:5526:ogejcoyb:sjqdjxdtncbk",
  "140.99.193.241:7619:ogejcoyb:sjqdjxdtncbk",
  "64.137.57.220:6229:ogejcoyb:sjqdjxdtncbk",
  "140.99.203.83:5960:ogejcoyb:sjqdjxdtncbk",
  "31.59.15.90:6357:ogejcoyb:sjqdjxdtncbk",
  "171.22.248.4:5896:ogejcoyb:sjqdjxdtncbk",
  "31.58.22.34:6614:ogejcoyb:sjqdjxdtncbk",
  "204.93.187.111:8121:ogejcoyb:sjqdjxdtncbk",
  "108.165.87.80:6543:ogejcoyb:sjqdjxdtncbk",
  "107.181.132.96:6074:ogejcoyb:sjqdjxdtncbk",
  "107.181.132.220:6198:ogejcoyb:sjqdjxdtncbk",
  "195.40.121.81:5264:ogejcoyb:sjqdjxdtncbk",
  "193.168.222.80:5765:ogejcoyb:sjqdjxdtncbk",
  "176.113.67.178:6141:ogejcoyb:sjqdjxdtncbk",
  "194.38.18.76:7138:ogejcoyb:sjqdjxdtncbk",
  "31.57.90.206:5775:ogejcoyb:sjqdjxdtncbk",
  "146.103.3.167:7220:ogejcoyb:sjqdjxdtncbk",
  "142.111.34.213:6178:ogejcoyb:sjqdjxdtncbk",
  "31.59.33.157:6733:ogejcoyb:sjqdjxdtncbk",
  "145.223.46.217:5767:ogejcoyb:sjqdjxdtncbk",
  "167.100.105.237:7806:ogejcoyb:sjqdjxdtncbk",
  "31.57.90.66:5635:ogejcoyb:sjqdjxdtncbk",
  "142.111.208.171:7135:ogejcoyb:sjqdjxdtncbk",
];

function buildProxies(): ParsedProxy[] {
  const out: ParsedProxy[] = [];
  for (const raw of rawProxies) {
    const parsed = parseProxy(raw);
    if (parsed?.ok) {
      out.push(parsed.proxy);
    }
  }
  return out;
}

const proxies: ParsedProxy[] = buildProxies();
const cooldownMs = 180_000;

export function createFallbackProxyPool(): FallbackProxyPool {
  const downUntil = new Map<string, number>();

  return {
    pick() {
      const now = Date.now();
      const healthy = proxies.filter((proxy) => (downUntil.get(proxy.hostPort) ?? 0) <= now);
      const pool = healthy.length > 0 ? healthy : proxies;
      if (pool.length === 0) {
        return undefined;
      }
      return pool[Math.floor(Math.random() * pool.length)];
    },

    markFailed(proxy) {
      downUntil.set(proxy.hostPort, Date.now() + cooldownMs);
    },

    markSuccess(proxy) {
      downUntil.delete(proxy.hostPort);
    },
  };
}