/**
 * reCAPTCHA image-challenge solver (NoCaptchaAI) — backend integration.
 *
 * Importable by any gate/checkouter:
 *   import { RecaptchaSolver, noCaptchaSolve } from "@/integrations/captcha-solver";
 *
 * The solver delegates tile selection to NoCaptchaAI and is driven through a
 * small BrowserDriver abstraction, so the backend can plug it into whatever
 * session/transport it already uses (impit session, Selenium driver, etc.)
 * without hard-coding a browser library here.
 */
const NOCAPTCHA_API_BASE = "https://api.nocaptchaai.com";
const NOCAPTCHA_SOLVE_ENDPOINT = `${NOCAPTCHA_API_BASE}/solve`;
const sleepTimeoutMs = 30_000;

export class NoCaptchaAIError extends Error {}

export type CaptchaSettings = {
  readonly captchaEnabled: boolean;
  readonly recaptchaEnabled: boolean;
  readonly autoOpen: boolean;
  readonly autoSolve: boolean;
  readonly apiKey: string | null;
};

export const defaultSettings: CaptchaSettings = {
  captchaEnabled: true,
  recaptchaEnabled: true,
  autoOpen: true,
  autoSolve: true,
  apiKey: process.env.NOCAPTCHA_API_KEY ?? null,
};

export type SolveStats = {
  attempts: number;
  successes: number;
  failures: number;
};

export type NoCaptchaSolveResult = {
  readonly success: boolean;
  readonly tileSelections?: readonly unknown[];
  readonly token?: string;
  readonly error?: string;
};

export function sleep(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export type NoCaptchaClient = {
  readonly solveRecaptcha: (input: {
    readonly task: string;
    readonly images: readonly string[];
    readonly grid: string;
    readonly pageUrl?: string;
    readonly maxWaitSec?: number;
  }) => Promise<NoCaptchaSolveResult>;
};

export function createNoCaptchaClient(apiKey: string | null): NoCaptchaClient {
  if (!apiKey) {
    throw new NoCaptchaAIError("NoCaptcha AI API key required");
  }
  const resolvedKey = apiKey;

  const pollResult = async (taskId: string, maxWaitSec: number): Promise<Record<string, unknown>> => {
    const url = `${NOCAPTCHA_API_BASE}/result/${taskId}`;
    let waited = 0;
    while (waited < maxWaitSec) {
      try {
        const response = await fetch(url, {
          headers: { apikey: resolvedKey },
          signal: AbortSignal.timeout(sleepTimeoutMs),
        });
        if (response.ok) {
          const data = asRecord(await response.json());
          const status = asString(data.status);
          if (status === "solved" || status === "failed") return data;
        }
      } catch {
        // ignore transient poll errors
      }
      await sleep(3);
      waited += 3;
    }
    throw new NoCaptchaAIError("timeout");
  };

  const solveRecaptcha: NoCaptchaClient["solveRecaptcha"] = async ({
    task,
    images,
    grid,
    pageUrl = "",
    maxWaitSec = 120,
  }) => {
    const payload = {
      key: resolvedKey,
      method: "recaptcha",
      task,
      grid,
      images,
      url: pageUrl,
    };
    let data: Record<string, unknown>;
    try {
      const response = await fetch(NOCAPTCHA_SOLVE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: resolvedKey },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) {
        throw new NoCaptchaAIError(`HTTP ${response.status}`);
      }
      data = asRecord(await response.json());
    } catch (error) {
      if (error instanceof NoCaptchaAIError) throw error;
      throw new NoCaptchaAIError((error as Error).message);
    }

    if ("task_id" in data || asString(data.status) === "pending") {
      const taskId = asString(data.task_id) || asString(data.id);
      data = await pollResult(taskId, maxWaitSec);
    }

    if (asString(data.status) === "solved" || data.solution) {
      const solution = asRecord(data.solution ?? data);
      const rawSelections =
        solution.tileSelections ?? solution.solution ?? solution.answer;
      return {
        success: true,
        tileSelections: Array.isArray(rawSelections) ? rawSelections : undefined,
        token: asString(solution.token) || asString(solution.gRecaptchaResponse) || undefined,
      };
    }
    if (data.error) return { success: false, error: asString(data.error) };
    return { success: true, token: asString(data.token) || undefined };
  };

  return { solveRecaptcha };
}

/** Convenience helper: solve one challenge tile grid, no browser abstraction. */
export async function noCaptchaSolve(input: {
  readonly task: string;
  readonly images: readonly string[];
  readonly grid: string;
  readonly pageUrl?: string;
  readonly apiKey?: string;
}): Promise<NoCaptchaSolveResult> {
  const client = createNoCaptchaClient(input.apiKey ?? process.env.NOCAPTCHA_API_KEY ?? null);
  return client.solveRecaptcha({
    task: input.task,
    images: input.images,
    grid: input.grid,
    pageUrl: input.pageUrl,
  });
}

/** Minimal abstraction the backend can supply to drive a reCAPTCHA challenge. */
export type CaptchaDriver = {
  readonly currentUrl: () => string | null;
  readonly query: (selector: string) => Promise<boolean>;
  readonly count: (selector: string) => Promise<number>;
  readonly text: (selector: string) => Promise<string>;
  readonly attr: (selector: string, name: string) => Promise<string>;
  readonly click: (selector: string) => Promise<void>;
  readonly script: (code: string, arg?: unknown) => Promise<unknown>;
  readonly imageToBase64: (selector: string) => Promise<string | null>;
};

export type ChallengeType = 0 | 1 | 2; // 0 = 3x3, 1 = 1x1 dynamic, 2 = 4x4

export type ChallengeData = {
  readonly task: string;
  readonly type: ChallengeType;
  readonly tileCount: number;
  readonly imageSelector: string;
  readonly waitAfterSolve: boolean;
};

export class RecaptchaSolver {
  private handling = false;
  readonly stats: SolveStats = { attempts: 0, successes: 0, failures: 0 };
  private readonly nocaptcha: NoCaptchaClient;
  private readonly settings: CaptchaSettings;

  constructor(
    private readonly driver: CaptchaDriver,
    settings?: Partial<CaptchaSettings>,
  ) {
    this.settings = { ...defaultSettings, ...settings };
    this.nocaptcha = createNoCaptchaClient(
      this.settings.apiKey ?? process.env.NOCAPTCHA_API_KEY ?? null,
    );
  }

  async isAnchorFrame(): Promise<boolean> {
    const url = this.driver.currentUrl() ?? "";
    return url.includes("google.com") && url.includes("/anchor");
  }

  async isChallengeFrame(): Promise<boolean> {
    const url = this.driver.currentUrl() ?? "";
    return url.includes("google.com") && (url.includes("/bframe") || url.includes("/reload"));
  }

  async hasCheckbox(): Promise<boolean> {
    if (await this.isChallengeFrame()) return false;
    return this.driver.query(".recaptcha-checkbox");
  }

  async isCheckboxChecked(): Promise<boolean> {
    if (!(await this.driver.query(".recaptcha-checkbox"))) return false;
    const cls = await this.driver.attr(".recaptcha-checkbox", "class");
    const aria = await this.driver.attr(".recaptcha-checkbox", "aria-checked");
    return cls.includes("recaptcha-checkbox-checked") || aria === "true";
  }

  async clickCheckbox(): Promise<boolean> {
    if (!(await this.driver.query(".recaptcha-checkbox"))) return false;
    await this.driver.click(".recaptcha-checkbox");
    await sleep(1.5);
    return this.isCheckboxChecked();
  }

  async hasChallenge(): Promise<boolean> {
    if (await this.isChallengeFrame()) {
      const instr = await this.driver.query(".rc-imageselect-instructions");
      const target = await this.driver.query(".rc-imageselect, .rc-imageselect-target");
      const table = await this.driver.query("table.rc-imageselect-table");
      const imgs = (await this.driver.count("table tr td img")) > 0;
      return instr || target || (table && imgs);
    }
    return (
      (await this.driver.query(".rc-imageselect")) ||
      (await this.driver.query(".rc-imageselect-target")) ||
      (await this.driver.query(".rc-imageselect-instructions"))
    );
  }

  async isSolved(): Promise<boolean> {
    if (await this.driver.query('textarea[name="g-recaptcha-response"]')) {
      if (await this.driver.attr('textarea[name="g-recaptcha-response"]', "value")) return true;
    }
    if ((await this.isCheckboxChecked()) && !(await this.hasChallenge())) return true;
    return false;
  }

  async isDosChallenge(): Promise<boolean> {
    return this.driver.query(".rc-doscaptcha-header");
  }

  async isVerifyDisabled(): Promise<boolean> {
    if (!(await this.driver.query("#recaptcha-verify-button"))) return false;
    return (await this.driver.attr("#recaptcha-verify-button", "disabled")) !== "";
  }

  async getImageChallenge(): Promise<ChallengeData | null> {
    if (!(await this.driver.query(".rc-imageselect-instructions"))) return null;
    const rawTask = await this.driver.text(".rc-imageselect-instructions");
    const task = rawTask.split("\n").slice(0, 2).join(" ").replace(/\s+/g, " ").trim();

    await sleep(0.5);
    const collect = async (): Promise<{ cells: number; images: number }> => ({
      cells: await this.driver.count("table tr td"),
      images: await this.driver.count("table tr td img"),
    });
    let { cells, images } = await collect();
    if (cells !== 9 && cells !== 16) {
      await sleep(1.0);
      ({ cells, images } = await collect());
      if (cells !== 9 && cells !== 16) return null;
    }
    if (images !== 9 && images !== 16) return null;

    let type: ChallengeType = 0;
    if (cells === 16) type = 2;
    else if (await this.hasDynamicTileClass()) type = 1;

    const lineCount = rawTask.split("\n").length;
    const waitAfterSolve = lineCount === 3 && type !== 2;

    return {
      task,
      type,
      tileCount: cells,
      imageSelector: "table tr td img",
      waitAfterSolve,
    };
  }

  private async hasDynamicTileClass(): Promise<boolean> {
    const count = await this.driver.count("table tr td img");
    for (let i = 0; i < count; i += 1) {
      const cls = await this.driver.attr(`table tr td img:nth-of-type(${i + 1})`, "class");
      if (cls.includes("rc-image-tile-11")) return true;
    }
    return false;
  }

  private async collectBase64Images(selector: string, max: number): Promise<string[]> {
    const out: string[] = [];
    for (let i = 0; i < max; i += 1) {
      const b64 = await this.driver.imageToBase64(`${selector}:nth-of-type(${i + 1})`);
      if (b64) out.push(b64);
    }
    return out;
  }

  async solveImageChallenge(challenge: ChallengeData): Promise<boolean> {
    const gridMap: Readonly<Record<number, string>> = { 0: "3x3", 1: "1x1", 2: "4x4" };
    const grid = gridMap[challenge.type] ?? "3x3";
    const b64List = await this.collectBase64Images(challenge.imageSelector, 1);
    if (b64List.length === 0) return false;

    let response: NoCaptchaSolveResult;
    try {
      response = await this.nocaptcha.solveRecaptcha({
        task: challenge.task,
        images: b64List,
        grid,
        pageUrl: this.driver.currentUrl() ?? "",
      });
    } catch {
      return false;
    }
    if (!response.success) return false;

    const selections = response.tileSelections;
    if (selections && selections.length > 0) {
      return this.clickTiles(challenge, selections);
    }
    return Boolean(response.token);
  }

  async clickTiles(challenge: ChallengeData, selections: readonly unknown[]): Promise<boolean> {
    const gridSize = challenge.type === 2 ? 4 : 3;
    for (let i = 0; i < selections.length; i += 1) {
      const shouldSelect = selections[i] === true || selections[i] === 1 || selections[i] === "1";
      if (!shouldSelect) continue;
      const row = Math.floor(i / gridSize) + 1;
      const col = (i % gridSize) + 1;
      await this.driver.click(`tr:nth-child(${row}) td:nth-child(${col})`);
      await sleep(0.15);
    }
    await sleep(0.3);
    if (await this.driver.query("#recaptcha-verify-button")) {
      if (!(await this.isVerifyDisabled())) {
        await this.driver.click("#recaptcha-verify-button");
      }
    }
    return true;
  }

  async handleRecaptcha(): Promise<boolean> {
    if (this.handling) return false;
    const s = this.settings;
    if (!(s.captchaEnabled && s.recaptchaEnabled && s.autoSolve)) return false;
    this.handling = true;
    try {
      await sleep(1.0);
      if (await this.isSolved()) return true;
      if (await this.hasCheckbox()) {
        const checked = await this.clickCheckbox();
        if (checked) {
          for (let i = 0; i < 10; i += 1) {
            await sleep(0.5);
            if (await this.isSolved()) return true;
            if (await this.hasChallenge()) break;
          }
        }
      }
      return false;
    } finally {
      this.handling = false;
    }
  }

  async handleChallengeFrame(): Promise<boolean> {
    if (this.handling) return false;
    const s = this.settings;
    if (!(s.captchaEnabled && s.recaptchaEnabled && s.autoSolve)) return false;
    this.handling = true;
    try {
      await sleep(2.0);
      for (let attempt = 0; attempt < 10; attempt += 1) {
        this.stats.attempts += 1;
        let guard = 0;
        while (((await this.isDosChallenge()) || (await this.isVerifyDisabled())) && guard < 30) {
          await sleep(1.0);
          guard += 1;
        }
        const challenge = await this.getImageChallenge();
        if (challenge) {
          const ok = await this.solveImageChallenge(challenge);
          if (ok) {
            this.stats.successes += 1;
            await sleep(3.0);
            if (!(await this.hasChallenge())) return true;
            await sleep(2.0);
            continue;
          }
          this.stats.failures += 1;
          await sleep(2.0);
        } else {
          await sleep(2.0);
        }
      }
      return false;
    } finally {
      this.handling = false;
    }
  }
}