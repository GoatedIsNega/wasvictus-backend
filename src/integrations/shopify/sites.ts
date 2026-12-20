export type GoodSite = {
  readonly site: string;
  readonly host: string;
  readonly amount: number;
  readonly gateway: string;
  readonly variantId: string;
};

const candidatePaths = [
  `${import.meta.dir}/../../../../good_sites.txt`,
  `${import.meta.dir}/../../../good_sites.txt`,
];

const linePattern =
  /^(?<site>\S+?)\s*:\s*(?<amount>\d+(?:\.\d+)?)\s*:\s*(?<gate>[^:]+?)(?:\s*:\s*(?<variant>\d+))?$/;

function normalizeHost(site: string): string {
  const bare = site.trim().toLowerCase().replace(/^https?:\/\//, "");
  const host = bare.split("/")[0] ?? "";
  return host.startsWith("www.") ? host.slice(4) : host;
}

function parseLine(line: string): GoodSite | undefined {
  const match = linePattern.exec(line.trim());
  if (!match?.groups) return undefined;
  const site = match.groups.site;
  const amount = match.groups.amount;
  const gate = match.groups.gate;
  const variant = match.groups.variant;
  if (!site || !amount || !gate) return undefined;
  return {
    site,
    host: normalizeHost(site),
    amount: Number(amount),
    gateway: gate.trim(),
    variantId: variant?.trim() ?? "",
  };
}

type SiteCache = { readonly mtimeMs: number; readonly sites: readonly GoodSite[] };

let cache: SiteCache | undefined;

async function resolveSitesFile(): Promise<ReturnType<typeof Bun.file> | null> {
  for (const candidate of candidatePaths) {
    const file = Bun.file(candidate);
    if (await file.exists()) return file;
  }
  return null;
}

export async function loadGoodSites(): Promise<readonly GoodSite[]> {
  const file = await resolveSitesFile();
  if (!file) return [];
  const mtimeMs = file.lastModified;
  if (cache && cache.mtimeMs === mtimeMs) return cache.sites;

  const text = await file.text();
  const sites: GoodSite[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parsed = parseLine(line);
    if (parsed) sites.push(parsed);
  }
  cache = { mtimeMs, sites };
  return sites;
}

export async function pickSite(
  exclude?: ReadonlySet<string>,
): Promise<GoodSite | undefined> {
  const all = (await loadGoodSites()).filter(
    (site) => site.amount > 0 && site.amount < 10 && site.variantId,
  );
  if (all.length === 0) return undefined;

  const excluded = exclude ?? new Set<string>();
  const available = all.filter((site) => !excluded.has(site.host));
  const pool = available.length > 0 ? available : all;
  return pool[Math.floor(Math.random() * pool.length)];
}
