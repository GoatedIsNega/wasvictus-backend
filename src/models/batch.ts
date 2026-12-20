export type BatchStatus = "pending" | "running" | "completed" | "failed";

export type CheckStatus = "pending" | "live" | "dead" | "unknown";

export type Batch = {
  readonly id: number;
  readonly gateId: string;
  readonly site: string | null;
  readonly proxy: string | null;
  readonly totalCards: number;
  readonly processed: number;
  readonly liveHits: number;
  readonly deadHits: number;
  readonly status: BatchStatus;
  readonly createdAt: string;
};

export type BatchResult = {
  readonly id: number;
  readonly card: string;
  readonly status: CheckStatus;
  readonly message: string | null;
  readonly price: string | null;
  readonly gateway: string | null;
  readonly createdAt: string;
};

export type BatchDetail = {
  readonly batch: Batch;
  readonly results: readonly BatchResult[];
};

export type CreateBatchInput = {
  readonly userId: number;
  readonly gateId: string;
  readonly site?: string;
  readonly proxy?: string;
  readonly totalCards: number;
};

export type AppendResultInput = {
  readonly batchId: number;
  readonly card: string;
  readonly status: CheckStatus;
  readonly message?: string;
  readonly price?: string;
  readonly gateway?: string;
};

export type BatchCounters = {
  readonly processed: number;
  readonly liveHits: number;
  readonly deadHits: number;
  readonly status: BatchStatus;
};
