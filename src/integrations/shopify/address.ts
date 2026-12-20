export type BuyerAddress = {
  readonly street: string;
  readonly address2: string;
  readonly city: string;
  readonly state: string;
  readonly postcode: string;
  readonly country: string;
  readonly currency: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
  readonly email: string;
  readonly emailChanged: boolean;
};

type Preset = {
  readonly street: string;
  readonly address2: string;
  readonly city: string;
  readonly state: string;
  readonly postcode: string;
  readonly latitude: number;
  readonly longitude: number;
};

const presets: Readonly<Record<string, Preset>> = {
  GB: { street: "11N Mary Slessor Square", address2: "Unit 2", city: "Dundee", state: "SCT", postcode: "DD4 6BW", latitude: 56.4619909, longitude: -2.8883283 },
  CA: { street: "11n Lane Street", address2: "Suite 300", city: "Barry's Bay", state: "ON", postcode: "K0J 2M0", latitude: 45.4869067, longitude: -77.6817628 },
  AU: { street: "94 Swanston Street", address2: "Level 4", city: "Wingham", state: "NSW", postcode: "2429", latitude: -31.8643333, longitude: 152.3700861 },
  IN: { street: "bhagirathpura indore", address2: "Plot 45", city: "indore", state: "MP", postcode: "452003", latitude: 22.7170934, longitude: 75.8626207 },
  NZ: { street: "29 Beach Road", address2: "Unit 1", city: "Auckland", state: "AUK", postcode: "1010", latitude: -36.8446825, longitude: 174.7668155 },
  DE: { street: "Friedrichstrasse 123", address2: "", city: "Berlin", state: "BE", postcode: "10117", latitude: 52.52, longitude: 13.405 },
  CH: { street: "Gotthardstrasse 17", address2: "", city: "Schweiz", state: "SZ", postcode: "6430", latitude: 46.948, longitude: 7.4474 },
  FR: { street: "15 Rue de Rivoli", address2: "", city: "Paris", state: "IDF", postcode: "75001", latitude: 48.8566, longitude: 2.3522 },
  NL: { street: "Keizersgracht 520", address2: "", city: "Amsterdam", state: "NH", postcode: "1017 EK", latitude: 52.3676, longitude: 4.9041 },
  IT: { street: "Via Roma 45", address2: "", city: "Milano", state: "MI", postcode: "20121", latitude: 45.4642, longitude: 9.19 },
  ES: { street: "Calle Gran Via 28", address2: "", city: "Madrid", state: "M", postcode: "28013", latitude: 40.4168, longitude: -3.7038 },
  JP: { street: "1-1-2 Marunouchi", address2: "", city: "Chiyoda-ku", state: "JP-13", postcode: "100-0005", latitude: 35.6812, longitude: 139.7671 },
  SG: { street: "1 Raffles Place", address2: "#20-01", city: "Singapore", state: "", postcode: "048616", latitude: 1.284, longitude: 103.851 },
  AE: { street: "Sheikh Zayed Road", address2: "Office 501", city: "Dubai", state: "DU", postcode: "00000", latitude: 25.2048, longitude: 55.2708 },
  HU: { street: "Vaci utca 22", address2: "", city: "Budapest", state: "BU", postcode: "1052", latitude: 47.4979, longitude: 19.0402 },
  BG: { street: "ul. Tsar Osvoboditel 15", address2: "", city: "Sofia", state: "SF", postcode: "1000", latitude: 42.6977, longitude: 23.3219 },
  CZ: { street: "Wenceslas Square 1", address2: "", city: "Prague", state: "PR", postcode: "110 00", latitude: 50.0813, longitude: 14.4241 },
  PL: { street: "ul. Nowy Swiat 21", address2: "", city: "Warsaw", state: "MZ", postcode: "00-029", latitude: 52.2322, longitude: 21.0207 },
  RO: { street: "Bulevardul Unirii 12", address2: "", city: "Bucharest", state: "B", postcode: "040031", latitude: 44.4268, longitude: 26.1025 },
  SE: { street: "Drottninggatan 53", address2: "", city: "Stockholm", state: "AB", postcode: "111 21", latitude: 59.3327, longitude: 18.0655 },
  NO: { street: "Karl Johans gate 1", address2: "", city: "Oslo", state: "03", postcode: "0154", latitude: 59.9139, longitude: 10.7522 },
  DK: { street: "Stroget 20", address2: "", city: "Copenhagen", state: "84", postcode: "1160", latitude: 55.6761, longitude: 12.5683 },
};

const fallbackPreset: Preset = {
  street: "11n lane avenue south",
  address2: "Apt 101",
  city: "Jacksonville",
  state: "FL",
  postcode: "32210",
  latitude: 30.2949167,
  longitude: -81.7275372,
};

const currencyCountries: Readonly<Record<string, string>> = {
  GBP: "GB", CAD: "CA", AUD: "AU", INR: "IN", NZD: "NZ", EUR: "DE",
  USD: "US", CHF: "CH", JPY: "JP", SGD: "SG", AED: "AE", HUF: "HU",
  BGN: "BG", CZK: "CZ", PLN: "PL", RON: "RO", SEK: "SE", NOK: "NO",
  DKK: "DK",
};

const countryCurrencies: Readonly<Record<string, string>> = {
  GB: "GBP", CA: "CAD", AU: "AUD", IN: "INR", NZ: "NZD", DE: "EUR",
  US: "USD", CH: "CHF", FR: "EUR", NL: "EUR", IT: "EUR", ES: "EUR",
  JP: "JPY", SG: "SGD", AE: "AED", HU: "HUF", BG: "BGN", CZ: "CZK",
  PL: "PLN", RO: "RON", SE: "SEK", NO: "NOK", DK: "DKK",
};

const tldCountries: ReadonlyArray<readonly [string, string]> = [
  [".us", "US"], [".uk", "GB"], [".in", "IN"], [".ca", "CA"], [".au", "AU"],
  [".de", "DE"], [".ch", "CH"], [".fr", "FR"], [".nl", "NL"], [".it", "IT"],
  [".es", "ES"], [".jp", "JP"], [".sg", "SG"], [".ae", "AE"], [".nz", "NZ"],
  [".bg", "BG"], [".hu", "HU"], [".cz", "CZ"], [".pl", "PL"], [".ro", "RO"],
  [".se", "SE"], [".no", "NO"], [".dk", "DK"],
];

export function resolveCountry(currency: string, host: string, fallback: string): string {
  const fromCurrency = currencyCountries[currency.toUpperCase()];
  if (fromCurrency) return fromCurrency;
  const lowerHost = host.toLowerCase();
  for (const [tld, country] of tldCountries) {
    if (lowerHost.includes(tld)) return country;
  }
  return fallback || "US";
}

export function currencyForCountry(country: string): string {
  return countryCurrencies[country] ?? "USD";
}

export function buildBuyerAddress(country: string, currency: string): BuyerAddress {
  const preset = presets[country] ?? fallbackPreset;
  return {
    street: preset.street,
    address2: preset.address2,
    city: preset.city,
    state: preset.state,
    postcode: preset.postcode,
    country,
    currency: currency || currencyForCountry(country),
    latitude: preset.latitude,
    longitude: preset.longitude,
    firstName: "royo",
    lastName: "almo",
    phone: "+18103646394",
    email: "roycarson20@gmail.com",
    emailChanged: false,
  };
}
