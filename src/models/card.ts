export type CardBrand =
  | "visa"
  | "mastercard"
  | "amex"
  | "diners"
  | "discover"
  | "jcb"
  | "unionpay";

export type ParsedCard = {
  readonly number: string;
  readonly brand: CardBrand;
  readonly month: number;
  readonly year: number;
  readonly cvv: string;
  readonly last4: string;
  readonly isExpired: boolean;
};

export type CardValidationResult =
  | { readonly ok: true; readonly card: ParsedCard }
  | { readonly ok: false; readonly error: string };

type BrandRule = {
  readonly brand: CardBrand;
  readonly lengths: readonly number[];
  readonly cvvLength: number;
  readonly matches: (number: string) => boolean;
};

const brandRules: readonly BrandRule[] = [
  {
    brand: "visa",
    lengths: [16],
    cvvLength: 3,
    matches: (number) => number.startsWith("4"),
  },
  {
    brand: "mastercard",
    lengths: [16],
    cvvLength: 3,
    matches: (number) => {
      const prefix2 = Number(number.slice(0, 2));
      const prefix4 = Number(number.slice(0, 4));
      return (prefix2 >= 51 && prefix2 <= 55) || (prefix4 >= 2221 && prefix4 <= 2720);
    },
  },
  {
    brand: "amex",
    lengths: [15],
    cvvLength: 4,
    matches: (number) => number.startsWith("34") || number.startsWith("37"),
  },
  {
    brand: "diners",
    lengths: [14],
    cvvLength: 3,
    matches: (number) => {
      const prefix2 = Number(number.slice(0, 2));
      const prefix3 = Number(number.slice(0, 3));
      return (prefix3 >= 300 && prefix3 <= 305) || prefix2 === 36 || prefix2 === 38 || prefix2 === 39;
    },
  },
  {
    brand: "discover",
    lengths: [16, 19],
    cvvLength: 3,
    matches: (number) => {
      const prefix3 = Number(number.slice(0, 3));
      const prefix6 = Number(number.slice(0, 6));
      return (
        number.startsWith("6011") ||
        number.startsWith("65") ||
        (prefix3 >= 644 && prefix3 <= 649) ||
        (prefix6 >= 622126 && prefix6 <= 622925)
      );
    },
  },
  {
    brand: "jcb",
    lengths: [16, 17, 18, 19],
    cvvLength: 3,
    matches: (number) => number.startsWith("35"),
  },
  {
    brand: "unionpay",
    lengths: [16, 17, 18, 19],
    cvvLength: 3,
    matches: (number) => number.startsWith("62"),
  },
];

export function luhnCheck(number: string): boolean {
  if (!/^\d+$/.test(number)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let index = number.length - 1; index >= 0; index -= 1) {
    let digit = Number(number[index]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function detectCardBrand(number: string): CardBrand | undefined {
  const digits = number.replace(/[\s-]/g, "");
  return brandRules.find((rule) => rule.matches(digits))?.brand;
}

export function parseCard(input: string, now: Date = new Date()): CardValidationResult {
  if (!input || !input.trim()) {
    return { ok: false, error: "Missing cc" };
  }

  const parts = input.split("|").map((part) => part.trim());
  if (parts.length !== 4) {
    return { ok: false, error: "Invalid cc format, expected number|month|year|cvv" };
  }

  const [rawNumber = "", rawMonth = "", rawYear = "", rawCvv = ""] = parts;

  if (!rawNumber) {
    return { ok: false, error: "Missing card number" };
  }
  if (!rawMonth) {
    return { ok: false, error: "Missing month" };
  }
  if (!rawYear) {
    return { ok: false, error: "Missing year" };
  }
  if (!rawCvv) {
    return { ok: false, error: "Missing cvv" };
  }

  const number = rawNumber.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(number)) {
    return { ok: false, error: "Invalid card number" };
  }

  const rule = brandRules.find((candidate) => candidate.matches(number));
  if (!rule) {
    return { ok: false, error: "Invalid card type" };
  }

  if (!rule.lengths.includes(number.length)) {
    return { ok: false, error: `Invalid ${rule.brand} card number length` };
  }

  if (!luhnCheck(number)) {
    return { ok: false, error: "Invalid card number, luhn check failed" };
  }

  if (!/^\d{1,2}$/.test(rawMonth)) {
    return { ok: false, error: "Invalid month" };
  }
  const month = Number(rawMonth);
  if (month < 1 || month > 12) {
    return { ok: false, error: "Invalid month" };
  }

  let year: number;
  if (/^\d{2}$/.test(rawYear)) {
    year = 2000 + Number(rawYear);
  } else if (/^20\d{2}$/.test(rawYear)) {
    year = Number(rawYear);
  } else {
    return { ok: false, error: "Invalid year" };
  }

  if (!/^\d+$/.test(rawCvv) || rawCvv.length !== rule.cvvLength) {
    return { ok: false, error: `Invalid cvv for ${rule.brand}` };
  }

  const isExpired =
    year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1);

  return {
    ok: true,
    card: {
      number,
      brand: rule.brand,
      month,
      year,
      cvv: rawCvv,
      last4: number.slice(-4),
      isExpired,
    },
  };
}

export function isValidCard(input: string): boolean {
  return parseCard(input).ok;
}

export function validateCard(input: string): CardValidationResult {
  return parseCard(input);
}
