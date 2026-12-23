export type BuyerAddress = {
  readonly street: string;
  readonly address2: string;
  readonly city: string;
  readonly state: string;
  readonly postcode: string;
  readonly country: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
  readonly email: string;
  readonly emailChanged: boolean;
};

export type CompactAddress = {
  readonly address1: string;
  readonly city: string;
  readonly postalCode: string;
  readonly zoneCode: string;
  readonly phone: string;
  readonly countryCode: string;
};

export const currencyToCountry: Readonly<Record<string, string>> = {
  USD: "US",
  CAD: "CA",
  INR: "IN",
  AED: "AE",
  HKD: "HK",
  GBP: "GB",
  CHF: "CH",
  THB: "TH",
  JPY: "JP",
  KRW: "KR",
  SGD: "SG",
  CNY: "CN",
  AUD: "AU",
  NZD: "NZ",
  BRL: "BR",
  MXN: "MX",
  EUR: "DE",
};

export const countryToCurrency: Readonly<Record<string, string>> = {
  US: "USD",
  CA: "CAD",
  DE: "EUR",
  IE: "EUR",
  FR: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  CH: "CHF",
  GB: "GBP",
  AU: "AUD",
  NZ: "NZD",
  SG: "SGD",
  JP: "JPY",
  KR: "KRW",
  HK: "HKD",
  MX: "MXN",
  BR: "BRL",
  IN: "INR",
  TH: "THB",
  CN: "CNY",
  AE: "AED",
};

const shopifyPaymentsCountries: ReadonlySet<string> = new Set([
  "US", "CA", "GB", "IE", "AU", "NZ",
  "DE", "FR", "ES", "IT", "NL", "BE", "AT", "CH", "DK", "SE", "NO",
  "PT", "FI", "CZ", "RO", "PL",
  "SG", "HK", "JP", "MY",
  "BR", "MX", "AE", "PR",
]);

const usStreets: readonly string[] = [
  "Broadway Ave", "Maple Drive", "Oak Street", "Pine Ave", "Elm Street",
  "Cedar Lane", "Walnut Drive", "Cherry Street", "Birch Ave", "Spruce Rd",
  "Park Place", "Lake View Dr", "Highland Ave", "Sunset Blvd", "River Road",
  "Willow Way", "Aspen Court", "Magnolia St", "Juniper Lane", "Cypress Blvd",
];

type CityEntry = readonly [string, string, string, string];

const usCities: readonly CityEntry[] = [
  ["Chicago", "60613", "IL", "312"],
  ["Houston", "77002", "TX", "713"],
  ["Phoenix", "85001", "AZ", "602"],
  ["Philadelphia", "19103", "PA", "215"],
  ["San Diego", "92101", "CA", "619"],
  ["Dallas", "75201", "TX", "214"],
  ["Jacksonville", "32099", "FL", "904"],
  ["Seattle", "98101", "WA", "206"],
  ["Denver", "80201", "CO", "720"],
  ["Atlanta", "30301", "GA", "404"],
  ["Boston", "02101", "MA", "617"],
  ["Portland", "97201", "OR", "503"],
  ["Nashville", "37201", "TN", "615"],
  ["Louisville", "40201", "KY", "502"],
  ["Memphis", "38101", "TN", "901"],
];

const usTaxFree: readonly CityEntry[] = [
  ["Portland", "97204", "OR", "503"],
  ["Helena", "59601", "MT", "406"],
  ["Wilmington", "19801", "DE", "302"],
  ["Manchester", "03101", "NH", "603"],
];

type BookEntry = Omit<CompactAddress, "countryCode">;

const book: Readonly<Record<string, readonly BookEntry[]>> = {
  CA: [{ address1: "88 Queen Street", city: "Toronto", postalCode: "M5J2J3", zoneCode: "ON", phone: "4165550198" }],
  GB: [{ address1: "221B Baker Street", city: "London", postalCode: "NW16XE", zoneCode: "ENG", phone: "2079460123" }],
  IN: [{ address1: "221B MG Road", city: "Mumbai", postalCode: "400001", zoneCode: "MH", phone: "9876543210" }],
  AE: [{ address1: "Burj Khalifa Tower", city: "Dubai", postalCode: "00000", zoneCode: "DU", phone: "045551234" }],
  HK: [{ address1: "1 Nathan Road", city: "Kowloon", postalCode: "999077", zoneCode: "KLN", phone: "27361234" }],
  CH: [{ address1: "Gotthardstrasse 17", city: "Zurich", postalCode: "8001", zoneCode: "ZH", phone: "445512345" }],
  TH: [{ address1: "123 Sukhumvit Road", city: "Bangkok", postalCode: "10110", zoneCode: "BK", phone: "812345678" }],
  JP: [{ address1: "1-1 Shibuya", city: "Tokyo", postalCode: "1500002", zoneCode: "TK", phone: "9012345678" }],
  KR: [{ address1: "123 Gangnam-daero", city: "Seoul", postalCode: "06236", zoneCode: "SL", phone: "1012345678" }],
  SG: [{ address1: "1 Raffles Place", city: "Singapore", postalCode: "048616", zoneCode: "SG", phone: "65551234" }],
  CN: [{ address1: "8 Zhongguancun Street", city: "Beijing", postalCode: "100080", zoneCode: "BJ", phone: "1062512345" }],
  AU: [{ address1: "1 Martin Place", city: "Sydney", postalCode: "2000", zoneCode: "NSW", phone: "291234567" }],
  NZ: [{ address1: "157 Lambton Quay", city: "Wellington", postalCode: "6011", zoneCode: "WGN", phone: "44990010" }],
  BR: [{ address1: "Av Paulista 1000", city: "Sao Paulo", postalCode: "01310100", zoneCode: "SP", phone: "11987654321" }],
  MX: [{ address1: "Av Reforma 100", city: "Ciudad de Mexico", postalCode: "06600", zoneCode: "CMX", phone: "5512345678" }],
  DE: [{ address1: "Unter den Linden 1", city: "Berlin", postalCode: "10117", zoneCode: "BE", phone: "3022310000" }],
  FR: [{ address1: "1 Rue de Rivoli", city: "Paris", postalCode: "75001", zoneCode: "IDF", phone: "140205000" }],
  IT: [{ address1: "Via del Corso 1", city: "Rome", postalCode: "00186", zoneCode: "RM", phone: "0639967700" }],
  ES: [{ address1: "Gran Via 1", city: "Madrid", postalCode: "28013", zoneCode: "MD", phone: "915231234" }],
  NL: [{ address1: "Herengracht 1", city: "Amsterdam", postalCode: "1015BA", zoneCode: "NH", phone: "205551234" }],
};

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

export function generateUsAddress(): CompactAddress {
  const pool = Math.random() < 0.85 ? usTaxFree : usCities;
  const [city, zipc, state, area] = pick(pool);
  const num = randomInt(100, 9999);
  const street = `${num} ${pick(usStreets)}`;
  const tail = randomInt(1000, 9999);
  return {
    address1: street,
    city,
    postalCode: zipc,
    zoneCode: state,
    phone: `${area}555${tail}`,
    countryCode: "US",
  };
}

export function addressForCountry(country: string): CompactAddress | undefined {
  if (country === "US") return generateUsAddress();
  const entries = book[country];
  if (!entries || entries.length === 0) return undefined;
  const entry = pick(entries);
  return { ...entry, countryCode: country };
}

export function currencyForCountry(country: string): string {
  return countryToCurrency[country] ?? "USD";
}

export function pickAddress(currency: string): CompactAddress {
  const upper = (currency || "USD").toUpperCase();
  const country = currencyToCountry[upper];
  if (country && book[country] && shopifyPaymentsCountries.has(country)) {
    return addressForCountry(country) as CompactAddress;
  }
  if (country === "US") return generateUsAddress();
  if (country && book[country]) return addressForCountry(country) as CompactAddress;
  for (const [cur, mapped] of Object.entries(currencyToCountry)) {
    if (cur === upper && book[mapped] && shopifyPaymentsCountries.has(mapped)) {
      return addressForCountry(mapped) as CompactAddress;
    }
  }
  return generateUsAddress();
}

const firstNamePool: readonly string[] = [
  "James", "John", "Robert", "Michael", "William", "David",
  "Mary", "Patricia", "Jennifer", "Linda", "Thomas", "Charles",
];

const lastNamePool: readonly string[] = [
  "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia",
  "Miller", "Davis", "Rodriguez", "Wilson",
];

export function randomName(): readonly [string, string] {
  return [pick(firstNamePool), pick(lastNamePool)];
}

const emailDomains: readonly string[] = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com"];

export function generateEmail(firstName: string, lastName: string): string {
  return `${firstName.toLowerCase()}${lastName.toLowerCase()}${randomInt(10, 9999)}@${pick(emailDomains)}`;
}

export function buildBuyerAddress(
  compact: CompactAddress,
  firstName: string,
  lastName: string,
): BuyerAddress {
  const email = generateEmail(firstName, lastName);
  return {
    street: compact.address1,
    address2: "",
    city: compact.city,
    state: compact.zoneCode,
    postcode: compact.postalCode,
    country: compact.countryCode,
    firstName,
    lastName,
    phone: compact.phone,
    email,
    emailChanged: false,
  };
}

export function genPageId(): string {
  const hex = crypto.randomUUID().replace(/-/g, "");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12).toUpperCase()}-${hex.slice(12, 16).toUpperCase()}-${hex.slice(16, 20).toUpperCase()}-${hex.slice(20).toUpperCase()}`;
}

export function genAttemptToken(sourceId: string): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  let suffix = "";
  for (let index = 0; index < 11; index += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${sourceId}-${suffix}`;
}

export function paymentReferer(checkoutUrl: string): string {
  if (!checkoutUrl) return checkoutUrl;
  if (checkoutUrl.includes("/payment")) return checkoutUrl;
  const [baseRaw, query] = checkoutUrl.split("?", 2);
  const base = (baseRaw ?? "").replace(/\/+$/, "");
  const qs = query !== undefined ? `?${query}` : "";
  const withLocale = /^(.*?\/checkouts\/cn\/[^/]+)\/[a-z]{2}-[a-z]{2}$/.exec(base);
  if (withLocale?.[1]) return `${withLocale[1]}/payment${qs}`;
  const cnOnly = /^(.*?\/checkouts\/cn\/[^/]+)$/.exec(base);
  if (cnOnly?.[1]) return `${cnOnly[1]}/en-us/payment${qs}`;
  const generic = /^(.*?\/checkouts\/[^/]+)$/.exec(base);
  if (generic?.[1]) return `${generic[1]}/payment${qs}`;
  return checkoutUrl;
}