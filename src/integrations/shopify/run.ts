import type { ParsedCard } from "@/models/card";
import type { GoodSite } from "@/integrations/shopify/sites";
import { classifyCode, isCaptchaCode, retryableResults } from "@/integrations/shopify/classify";
import {
  createCardSession,
  createSession,
  loadCartAndStock,
  pollForReceipt,
  sendProposal,
  sendSubmit,
} from "@/integrations/shopify/checkout";

export type ShopifyVerdict = "charged" | "approved" | "declined" | "error";

export type ShopifyRunResult = {
  readonly response: string;
  readonly verdict: ShopifyVerdict;
  readonly gateway: string;
  readonly price: string;
};

function finalize(
  response: string,
  verdict: ShopifyVerdict,
  gateway: string,
  price: string,
): ShopifyRunResult {
  if (isCaptchaCode(response)) {
    return { response: "CARD_DECLINED", verdict: "declined", gateway, price };
  }
  return { response, verdict, gateway, price };
}

export async function runShopifyCheckout(
  site: GoodSite,
  card: ParsedCard,
  proxyUrl: string | undefined,
  nativeFetch: typeof fetch,
): Promise<ShopifyRunResult> {
  const session = createSession(site.site, proxyUrl, nativeFetch);
  const variantId = site.variantId;
  const price = site.amount.toFixed(2);

  const cart = await loadCartAndStock(session, variantId);
  if (!cart) {
    return finalize("SESSION_TOKEN_EMPTY", "error", "Unknown", price);
  }
  if (cart.outOfStock) {
    return finalize("OUT_OF_STOCK", "declined", "Unknown", price);
  }
  if (!cart.checkoutSignature) {
    return finalize("PROCESSING_UNKNOWN", "error", "Unknown", price);
  }

  const cctoken = await createCardSession(session, card, cart.address);
  if (!cctoken) {
    return finalize("PROCESSING_UNKNOWN", "error", "Unknown", price);
  }

  const proposal = await sendProposal(session, cart, variantId, price, null, "");
  if (!proposal) {
    return finalize("PROCESSING_UNKNOWN", "error", "Unknown", price);
  }

  const gateway = proposal.gateway !== "Unknown" ? proposal.gateway : cart.pageGateway || "Unknown";
  const reportPrice = proposal.price && proposal.price !== "0.00" ? proposal.price : price;

  const submit = await sendSubmit(session, cart, proposal, variantId, cctoken, null);
  if (!submit) {
    return finalize("PROCESSING_UNKNOWN", "error", gateway, reportPrice);
  }

  if (submit.receiptId) {
    const poll = await pollForReceipt(session, cart, submit.receiptId);
    if (poll) {
      if (poll.status === "confirmed") {
        return finalize("ORDER_PLACED", "charged", gateway, reportPrice);
      }
      if (poll.status === "approved") {
        return finalize(poll.message, "approved", gateway, reportPrice);
      }
      if (poll.status === "declined") {
        return finalize(poll.message, "declined", gateway, reportPrice);
      }
      return finalize(poll.message, "error", gateway, reportPrice);
    }
    if (submit.receiptType === "ProcessedReceipt") {
      return finalize("ORDER_PLACED", "charged", gateway, reportPrice);
    }
    return finalize("PROCESSING_STUCK", "error", gateway, reportPrice);
  }

  if (submit.errorCode) {
    const classified = classifyCode(submit.errorCode);
    return finalize(classified.response, classified.verdict, gateway, reportPrice);
  }

  return finalize("PROCESSING_UNKNOWN", "error", gateway, reportPrice);
}

export function isRetryableResult(response: string): boolean {
  return retryableResults.has(response);
}
