import type { ParsedCard } from "@/models/card";
import type { GoodSite } from "@/integrations/shopify/sites";
import { processShopifyCard } from "@/integrations/shopify/checkout";
import { classifyCode, retryableResults } from "@/integrations/shopify/classify";

export type ShopifyVerdict = "charged" | "approved" | "declined" | "error";

export type ShopifyRunResult = {
  readonly response: string;
  readonly verdict: ShopifyVerdict;
  readonly gateway: string;
  readonly price: string;
};

const declinedPrefixes: readonly string[] = [
  "CARD_DECLINED",
  "INSUFFICIENT_FUNDS",
  "INCORRECT_NUMBER",
  "EXPIRED_CARD",
  "INVALID_CVC",
  "INCORRECT_CVC",
  "INCORRECT_ZIP",
  "INCORRECT_PIN",
  "INCORRECT_ADDRESS",
  "NAME_MISMATCH",
  "DO_NOT_HONOR",
  "PAYMENT_METHOD_NOT_AVAILABLE",
];

function classifyFailure(message: string): ShopifyVerdict {
  const upper = message.trim().toUpperCase();
  const code = upper.split(":")[0]?.trim() ?? upper;
  for (const prefix of declinedPrefixes) {
    if (code.startsWith(prefix) || upper.startsWith(prefix)) return "declined";
  }
  const classified = classifyCode(code);
  return classified.verdict;
}

export async function runShopifyCheckout(
  site: GoodSite,
  card: ParsedCard,
  proxyUrl: string | undefined,
  nativeFetch: typeof fetch,
): Promise<ShopifyRunResult> {
  void nativeFetch;
  const price = site.amount.toFixed(2);
  const outcome = await processShopifyCard(
    {
      number: card.number,
      month: card.month,
      year: card.year,
      cvv: card.cvv,
    },
    site.site,
    site.variantId || null,
    proxyUrl,
  );

  if (outcome.success) {
    if (outcome.message === "ORDER_PAID") {
      return { response: outcome.message, verdict: "charged", gateway: outcome.gateway, price: outcome.price || price };
    }
    return { response: outcome.message, verdict: "approved", gateway: outcome.gateway, price: outcome.price || price };
  }

  const verdict = classifyFailure(outcome.message);
  return {
    response: outcome.message,
    verdict,
    gateway: outcome.gateway,
    price: outcome.price || price,
  };
}

export function isRetryableResult(response: string): boolean {
  return retryableResults.has(response);
}