import { Job, Queue, QueueEvents, Worker } from "bullmq";
import {
  SCRYFALL_PRINTINGS_JOB_OPTIONS,
  SCRYFALL_PRINTINGS_QUEUE
} from "../../queue/queue.constants";
import { ScryfallPrintingsProcessor } from "./scryfall-printings.processor";
import {
  ScryfallPrintingsJob,
  ScryfallService
} from "../scryfall.service";

function getRedisConnection() {
  const redisUrl = new URL(
    process.env.REDIS_URL ?? "redis://127.0.0.1:6379"
  );

  return {
    host: redisUrl.hostname,
    port: Number(redisUrl.port || 6379),
    username: redisUrl.username
      ? decodeURIComponent(redisUrl.username)
      : undefined,
    password: redisUrl.password
      ? decodeURIComponent(redisUrl.password)
      : undefined,
    db: redisUrl.pathname
      ? Number(redisUrl.pathname.slice(1))
      : 0,
    ...(redisUrl.protocol === "rediss:" ? { tls: {} } : {})
  };
}

describe("ScryfallPrintingsProcessor (BullMQ integration)", () => {
  jest.setTimeout(20_000);

  it("retries a failed job and completes it when the next attempt succeeds", async () => {
    const queueName = `${SCRYFALL_PRINTINGS_QUEUE}-retry-e2e-${process.pid}`;
    const connection = getRedisConnection();
    const queue = new Queue<ScryfallPrintingsJob>(queueName, {
      connection,
      defaultJobOptions: SCRYFALL_PRINTINGS_JOB_OPTIONS
    });
    const queueEvents = new QueueEvents(queueName, { connection });

    const syncPrintings = jest
      .fn<Promise<void>, [string, string]>()
      .mockRejectedValueOnce(new Error("temporary Scryfall failure"))
      .mockResolvedValue(undefined);

    const processor = new ScryfallPrintingsProcessor({
      syncPrintings
    } as unknown as ScryfallService);

    const worker = new Worker<ScryfallPrintingsJob>(
      queueName,
      (job) => processor.process(job),
      { connection }
    );

    try {
      await Promise.all([
        queue.waitUntilReady(),
        queueEvents.waitUntilReady(),
        worker.waitUntilReady()
      ]);

      const job = await queue.add("sync-printings", {
        cardId: "card-db-id",
        oracleId: "oracle-id"
      });

      await job.waitUntilFinished(queueEvents, 15_000);

      const persistedJob = await Job.fromId<ScryfallPrintingsJob>(
        queue,
        job.id!
      );

      expect(persistedJob).not.toBeNull();
      expect(persistedJob?.attemptsMade).toBe(2);
      expect(await job.getState()).toBe("completed");
      expect(syncPrintings).toHaveBeenCalledTimes(2);
      expect(syncPrintings).toHaveBeenNthCalledWith(
        1,
        "card-db-id",
        "oracle-id"
      );
      expect(syncPrintings).toHaveBeenNthCalledWith(
        2,
        "card-db-id",
        "oracle-id"
      );
      const logs = await queue.getJobLogs(persistedJob!.id!);
      expect(logs.logs).toContain("Printing synchronization started.");
      expect(logs.logs).toContain(
        "Printing synchronization failed: temporary Scryfall failure"
      );
      expect(logs.logs).toContain("Printing synchronization completed.");
    } finally {
      await worker.close();
      await queueEvents.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });
  it("manually retries an exhausted failed job with a fresh attempt allowance", async () => {
    const queueName = `${SCRYFALL_PRINTINGS_QUEUE}-manual-retry-e2e-${process.pid}`;
    const connection = getRedisConnection();
    const queue = new Queue<ScryfallPrintingsJob>(queueName, {
      connection,
      defaultJobOptions: SCRYFALL_PRINTINGS_JOB_OPTIONS
    });
    const queueEvents = new QueueEvents(queueName, { connection });

    const syncPrintings = jest
      .fn<Promise<void>, [string, string]>()
      .mockRejectedValueOnce(new Error("temporary Scryfall failure"))
      .mockResolvedValue(undefined);
    const processor = new ScryfallPrintingsProcessor({
      syncPrintings
    } as unknown as ScryfallService);
    const worker = new Worker<ScryfallPrintingsJob>(
      queueName,
      (job) => processor.process(job),
      { connection }
    );

    try {
      await Promise.all([
        queue.waitUntilReady(),
        queueEvents.waitUntilReady(),
        worker.waitUntilReady()
      ]);

      const failedJobIdPromise = new Promise<string>((resolve) => {
        queueEvents.on("failed", ({ jobId }) => resolve(jobId));
      });
      const job = await queue.add(
        "sync-printings",
        { cardId: "card-db-id", oracleId: "oracle-id" },
        { jobId: "manual-retry-job", attempts: 1, removeOnFail: false }
      );

      const failedJobId = await failedJobIdPromise;
      expect(failedJobId).toBe(job.id);

      const failedJob = await Job.fromId<ScryfallPrintingsJob>(
        queue,
        failedJobId
      );
      expect(failedJob).not.toBeNull();
      expect(await failedJob!.getState()).toBe("failed");

      const completedPromise = new Promise<void>((resolve) => {
        queueEvents.on("completed", ({ jobId }) => {
          if (jobId === failedJobId) resolve();
        });
      });

      await failedJob!.retry("failed", { resetAttemptsMade: true });
      await completedPromise;

      const retriedJob = await Job.fromId<ScryfallPrintingsJob>(
        queue,
        failedJobId
      );
      expect(await retriedJob!.getState()).toBe("completed");
      expect(syncPrintings).toHaveBeenCalledTimes(2);
    } finally {
      await worker.close();
      await queueEvents.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });

});
