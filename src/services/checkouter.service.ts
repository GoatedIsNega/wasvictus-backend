import { AppError } from "@/core/errors";
import { formatTimetaken, proxyHost } from "@/models/gate";
import type { GateStatus } from "@/models/gate";
import { parseCard } from "@/models/card";
import { parseProxy } from "@/models/proxy";
import type { BinLookup } from "@/integrations/bin-lookup";
import type { HitNotifier } from "@/integrations/hit-notifier";
import type { CheckouterInfo, CheckouterRequest, CheckouterResult, RawOutcome } from "@/models/checkouter";
import { classifyRawOutcome } from "@/models/checkouter";
import { adyenCheckout } from "@/integrations/checkouters/adyen";
import { checkoutComCheckout } from "@/integrations/checkouters/checkoutcom";
import { flipkartCheckout } from "@/integrations/checkouters/flipkart";
import { jioCheckout } from "@/integrations/checkouters/jio";
import { lemonSqueezyCheckout } from "@/integrations/checkouters/lemonsqueezy";
import { myntraCheckout } from "@/integrations/checkouters/myntra";
import { polarCheckout } from "@/integrations/checkouters/polar";
import { resolveStripeCheckout, payCheckout, confirmIntent } from "@/integrations/checkouters/stripe";
import { surfsharkCheckout } from "@/integrations/checkouters/surfshark";
import { whopCheckout } from "@/integrations/checkouters/whop";
import { zenCheckout } from "@/integrations/checkouters/zen";

export type CheckouterResponse = {
  readonly cc: string;
  readonly response: string;
  readonly status: GateStatus;
  readonly ip: string;
  readonly timetaken: string;
};

export type CheckouterService = {
  readonly check: (
    id: string,
    cc: string,
    input: {
      readonly url?: string;
      readonly key?: string;
      readonly secret?: string;
      readonly pno?: string;
      readonly amount?: string;
      readonly cookie?: string;
      readonly proxy?: string;
      readonly fetch: typeof fetch;
    },
  ) => Promise<CheckouterResponse>;
  readonly list: () => readonly CheckouterInfo[];
};

type Definition = {
  readonly id: string;
  readonly name: string;
  readonly input: CheckouterInfo["input"];
  readonly run: (request: CheckouterRequest) => Promise<RawOutcome>;
};

const definitions: readonly Definition[] = [
  {
    id: "stripe",
    name: "Stripe Co",
    input: "url",
    async run({ card, url, proxy, fetch }) {
      if (!url) {
        throw new Error("Missing Stripe checkout URL.");
      }
      const input = {
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      };
      const { sessionId, pk } = await resolveStripeCheckout(input, url);
      return payCheckout(input, sessionId, pk);
    },
  },
  {
    id: "sti",
    name: "Stripe Intent Co",
    input: "key",
    async run({ card, key, secret, proxy, fetch }) {
      if (!key || !secret) {
        throw new Error("Missing publishable key or client secret.");
      }
      return confirmIntent(
        { card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year }, proxyUrl: proxy, fetch },
        key,
        secret,
      );
    },
  },
  {
    id: "ady",
    name: "Adyen Co",
    input: "url",
    async run({ card, url, proxy, fetch }) {
      if (!url) throw new Error("Missing Adyen link.");
      return adyenCheckout({
        checkoutUrl: url,
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "whop",
    name: "Whop Co",
    input: "url",
    async run({ card, url, proxy, fetch }) {
      if (!url) throw new Error("Missing Whop link.");
      return whopCheckout({
        checkoutUrl: url,
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "zen",
    name: "Zen Co",
    input: "url",
    async run({ card, url, proxy, fetch }) {
      if (!url) throw new Error("Missing Zen checkout URL.");
      return zenCheckout({
        checkoutUrl: url,
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "cco",
    name: "Checkout.com Co",
    input: "url",
    async run({ card, url, proxy, fetch }) {
      if (!url) throw new Error("Missing Checkout.com link.");
      return checkoutComCheckout({
        checkoutUrl: url,
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "ls",
    name: "LemonSqueezy Co",
    input: "url",
    async run({ card, url, proxy, fetch }) {
      if (!url) throw new Error("Missing LemonSqueezy link.");
      return lemonSqueezyCheckout({
        checkoutUrl: url,
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "polar",
    name: "Polar.sh Co",
    input: "url",
    async run({ card, url, proxy, fetch }) {
      if (!url) throw new Error("Missing Polar checkout URL.");
      return polarCheckout({
        checkoutUrl: url,
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "surfshark",
    name: "Surfshark Co",
    input: "none",
    async run({ card, proxy, fetch }) {
      return surfsharkCheckout({
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "jio",
    name: "Jio Recharge",
    input: "jio",
    async run({ card, pno, amount, proxy, fetch }) {
      return jioCheckout({
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        pno,
        amount,
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "myntra",
    name: "Myntra",
    input: "myntra",
    async run({ card, url, cookie, proxy, fetch }) {
      return myntraCheckout({
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        productUrl: url,
        cookie: cookie ?? "",
        proxyUrl: proxy,
        fetch,
      });
    },
  },
  {
    id: "flipkart",
    name: "Flipkart",
    input: "flipkart",
    async run({ card, url, cookie, proxy, fetch }) {
      return flipkartCheckout({
        card: { number: card.number, cvv: card.cvv, month: card.month, year: card.year },
        productUrl: url,
        cookie: cookie ?? "",
        proxyUrl: proxy,
        fetch,
      });
    },
  },
];

const byId = new Map(definitions.map((definition) => [definition.id, definition]));

const checkouterTimeoutMs = 60_000;
const adyenCheckouterTimeoutMs = 30_000;

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("REQUEST TIMEOUT")), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function toResponse(cc: string, ip: string, timetaken: string, result: CheckouterResult): CheckouterResponse {
  return { cc, response: result.response, status: result.status, ip, timetaken };
}

export function createCheckouterService(
  bins?: BinLookup,
  hits?: HitNotifier,
): CheckouterService {
  return {
    list() {
      return definitions.map((definition) => ({
        id: definition.id,
        name: definition.name,
        input: definition.input,
      }));
    },

    async check(id, cc, input) {
      const definition = byId.get(id);
      if (!definition) {
        throw new AppError("NOT_FOUND", `Checkouter ${id} not found`);
      }
      const startedAt = performance.now();
      const proxyResult = parseProxy(input.proxy);
      const proxy = proxyResult?.ok ? proxyResult.proxy.url : undefined;
      const cardResult = parseCard(cc);
      if (!cardResult.ok) {
        return toResponse(cc, proxyHost(input.proxy) ?? "direct", "0ms", classifyRawOutcome({ status: "error", message: cardResult.error }));
      }
      try {
        const binPromise = bins?.find(cardResult.card.number.slice(0, 6));
        const timeoutMs =
          id === "ady" || id === "adyen" ? adyenCheckouterTimeoutMs : checkouterTimeoutMs;
        const outcome = await withTimeout(
          definition.run({
            checkouter: id,
            card: {
              number: cardResult.card.number,
              cvv: cardResult.card.cvv,
              month: cardResult.card.month,
              year: cardResult.card.year,
            },
            url: input.url,
            key: input.key,
            secret: input.secret,
            pno: input.pno,
            amount: input.amount,
            cookie: input.cookie,
            proxy,
            fetch: input.fetch,
          }),
          timeoutMs,
        );
        const timetaken = formatTimetaken(performance.now() - startedAt);
        const response = toResponse(
          cc,
          proxyResult?.ok ? proxyResult.proxy.hostPort : "direct",
          timetaken,
          classifyRawOutcome(outcome),
        );
        if (hits) {
          const bin = await binPromise;
          hits.notify({
            cc,
            status: response.status,
            response: response.response,
            gateId: id,
            timetaken: response.timetaken,
            bin,
          });
        }
        return response;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Checkouter request failed";
        return toResponse(
          cc,
          proxyResult?.ok ? proxyResult.proxy.hostPort : "direct",
          formatTimetaken(performance.now() - startedAt),
          { status: "error", response: message },
        );
      }
    },
  };
}