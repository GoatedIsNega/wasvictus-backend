import type { GateContext, GateModule, GateResult } from "@/models/gate";
import { pickSite } from "@/integrations/shopify/sites";
import { isRetryableResult, runShopifyCheckout } from "@/integrations/shopify/run";
import { gate as stripeGate } from "@/gates/stripe/stripe-4-99-2";
import { responses } from "@/gates/sh/responses";

const maxAttempts = 5;

function toGateResult(
  response: string,
  verdict: "charged" | "approved" | "declined" | "error",
): GateResult {
  if (verdict === "charged") return responses.charged(response);
  if (verdict === "approved") return responses.approved(response);
  if (verdict === "declined") return responses.declined(response);
  return responses.error(response);
}

function isIncorrectNumber(response: string): boolean {
  const normalized = response.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  return (
    (normalized.includes("INCORRECT") || normalized.includes("INVALID")) &&
    normalized.includes("NUMBER")
  );
}

async function recheckWithStripe(context: GateContext): Promise<GateResult | null> {
  try {
    return await stripeGate.check(context);
  } catch {
    return null;
  }
}

export const gate: GateModule = {
  command: "sh",
  category: "charge",
  async check(context) {
    const proxyUrl = context.parsedProxy?.url;
    const tried = new Set<string>();
    let last: GateResult = responses.error("No sites available");

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const site = await pickSite(tried);
      if (!site) break;
      tried.add(site.host);

      const result = await runShopifyCheckout(site, context.card, proxyUrl, context.fetch);
      last = toGateResult(result.response, result.verdict);

      if (!isRetryableResult(result.response)) break;
    }

    if (last.status !== "charged" && last.status !== "approved") {
      return last;
    }

    const recheck = await recheckWithStripe(context);
    if (!recheck) {
      return { ...last, notify: false };
    }
    if (isIncorrectNumber(recheck.response)) {
      return responses.declined("INCORRECT_CARD_NUMBER");
    }
    return last;
  },
};
