import type { Database } from "@/core/database";
import type {
  AppendResultInput,
  Batch,
  BatchCounters,
  BatchDetail,
  BatchResult,
  BatchStatus,
  CheckStatus,
  CreateBatchInput,
} from "@/models/batch";

type BatchRow = {
  id: number;
  gate_id: string;
  site: string | null;
  proxy: string | null;
  total_cards: number;
  processed: number;
  live_hits: number;
  dead_hits: number;
  status: string;
  created_at: Date;
};

type ResultRow = {
  id: number;
  card: string;
  status: string;
  message: string | null;
  price: string | null;
  gateway: string | null;
  created_at: Date;
};

export type BatchRepository = {
  readonly create: (input: CreateBatchInput) => Promise<Batch>;
  readonly findById: (userId: number, batchId: number) => Promise<BatchDetail | null>;
  readonly listRecent: (userId: number, limit: number) => Promise<readonly Batch[]>;
  readonly appendResult: (input: AppendResultInput) => Promise<void>;
  readonly updateCounters: (batchId: number, counters: BatchCounters) => Promise<void>;
  readonly listPending: (batchId: number) => Promise<readonly BatchResult[]>;
};

function toBatch(row: BatchRow): Batch {
  return {
    id: row.id,
    gateId: row.gate_id,
    site: row.site,
    proxy: row.proxy,
    totalCards: row.total_cards,
    processed: row.processed,
    liveHits: row.live_hits,
    deadHits: row.dead_hits,
    status: row.status as BatchStatus,
    createdAt: row.created_at.toISOString(),
  };
}

function toResult(row: ResultRow): BatchResult {
  return {
    id: row.id,
    card: row.card,
    status: row.status as CheckStatus,
    message: row.message,
    price: row.price,
    gateway: row.gateway,
    createdAt: row.created_at.toISOString(),
  };
}

export function createBatchRepository(sql: Database): BatchRepository {
  return {
    async create(input) {
      const rows = await sql<BatchRow[]>`
        insert into check_batches (user_id, gate_id, site, proxy, total_cards, status, updated_at)
        values (
          ${input.userId},
          ${input.gateId},
          ${input.site ?? null},
          ${input.proxy ?? null},
          ${input.totalCards},
          'pending',
          now()
        )
        returning id, gate_id, site, proxy, total_cards, processed, live_hits, dead_hits, status, created_at
      `;
      const row = rows[0];
      if (!row) {
        throw new Error("BATCH_CREATE_FAILED");
      }
      return toBatch(row);
    },

    async findById(userId, batchId) {
      const batches = await sql<BatchRow[]>`
        select id, gate_id, site, proxy, total_cards, processed, live_hits, dead_hits, status, created_at
        from check_batches
        where id = ${batchId} and user_id = ${userId}
        limit 1
      `;
      const batch = batches[0];
      if (!batch) {
        return null;
      }
      const results = await sql<ResultRow[]>`
        select id, card, status, message, price, gateway, created_at
        from check_results
        where batch_id = ${batchId}
        order by id asc
      `;
      return { batch: toBatch(batch), results: results.map(toResult) };
    },

    async listRecent(userId, limit) {
      const rows = await sql<BatchRow[]>`
        select id, gate_id, site, proxy, total_cards, processed, live_hits, dead_hits, status, created_at
        from check_batches
        where user_id = ${userId}
        order by created_at desc, id desc
        limit ${limit}
      `;
      return rows.map(toBatch);
    },

    async appendResult(input) {
      await sql`
        insert into check_results (batch_id, card, status, message, price, gateway)
        values (
          ${input.batchId},
          ${input.card},
          ${input.status},
          ${input.message ?? null},
          ${input.price ?? null},
          ${input.gateway ?? null}
        )
      `;
    },

    async updateCounters(batchId, counters) {
      await sql`
        update check_batches set
          processed = ${counters.processed},
          live_hits = ${counters.liveHits},
          dead_hits = ${counters.deadHits},
          status = ${counters.status},
          updated_at = now()
        where id = ${batchId}
      `;
    },

    async listPending(batchId) {
      const rows = await sql<ResultRow[]>`
        select id, card, status, message, price, gateway, created_at
        from check_results
        where batch_id = ${batchId} and status = 'pending'
        order by id asc
      `;
      return rows.map(toResult);
    },
  };
}
