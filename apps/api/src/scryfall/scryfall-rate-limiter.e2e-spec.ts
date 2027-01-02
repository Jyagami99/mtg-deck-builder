import Redis from "ioredis";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { ScryfallService } from "./scryfall.service";

const RATE_LIMIT_KEY = "mtg-deck-builder:scryfall:next-request";
const RATE_LIMIT_INTERVAL_MS = 100;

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
    // Keep this integration test isolated from the application's default DB.
    db: 15,
    ...(redisUrl.protocol === "rediss:" ? { tls: {} } : {})
  };
}

describe("Scryfall distributed rate limiter (Redis integration)", () => {
  jest.setTimeout(15_000);

  const connection = getRedisConnection();
  const redisClients = Array.from(
    { length: 4 },
    () => new Redis({ ...connection, maxRetriesPerRequest: null })
  );
  const services = redisClients.map(
    (redis) =>
      new ScryfallService(
        { get: jest.fn().mockReturnValue("RateLimiterE2E/1.0") } as unknown as ConfigService,
        { cardPrinting: { upsert: jest.fn() } } as unknown as PrismaService,
        {} as never,
        redis
      )
  );

  let fetchSpy: jest.SpyInstance;

  const mockScryfallResponse = () =>
    ({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        data: [],
        has_more: false
      })
    }) as unknown as Response;

  beforeAll(async () => {
    await Promise.all(redisClients.map((redis) => redis.ping()));
  });

  beforeEach(async () => {
    await redisClients[0].del(RATE_LIMIT_KEY);
    fetchSpy = jest
      .spyOn(global, "fetch")
      .mockImplementation(async () => mockScryfallResponse());
  });

  afterEach(async () => {
    fetchSpy.mockRestore();
    await redisClients[0].del(RATE_LIMIT_KEY);
  });

  afterAll(async () => {
    await Promise.all(redisClients.map((redis) => redis.quit()));
  });

  it("spaces concurrent Scryfall requests across independent service instances", async () => {
    const requestStartedAt: number[] = [];
    fetchSpy.mockImplementation(async () => {
      requestStartedAt.push(Date.now());
      return mockScryfallResponse();
    });

    await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        services[index % services.length].syncPrintings(
          `card-${index}`,
          `oracle-${index}`
        )
      )
    );

    const orderedStarts = requestStartedAt.sort((a, b) => a - b);
    expect(orderedStarts).toHaveLength(8);

    for (let index = 1; index < orderedStarts.length; index += 1) {
      expect(orderedStarts[index] - orderedStarts[index - 1]).toBeGreaterThanOrEqual(
        RATE_LIMIT_INTERVAL_MS - 25
      );
    }
  });

  it("keeps the Redis key alive until all reserved request slots have elapsed", async () => {
    const pendingRequests = Array.from({ length: 22 }, (_, index) =>
      services[index % services.length].syncPrintings(
        `card-ttl-${index}`,
        `oracle-ttl-${index}`
      )
    );

    try {
      // Allow all concurrent Lua reservations to complete before inspecting
      // the key's TTL and the timestamp of the next available slot.
      await new Promise((resolve) => setTimeout(resolve, 75));

      const [nextSlot, ttlMs, redisTime] = await Promise.all([
        redisClients[0].get(RATE_LIMIT_KEY),
        redisClients[0].pttl(RATE_LIMIT_KEY),
        redisClients[0].time()
      ]);

      expect(nextSlot).not.toBeNull();
      expect(ttlMs).toBeGreaterThan(0);

      const redisNowMs =
        Number(redisTime[0]) * 1000 +
        Math.floor(Number(redisTime[1]) / 1000);
      const remainingReservationMs = Number(nextSlot) - redisNowMs;

      expect(remainingReservationMs).toBeGreaterThan(0);
      expect(ttlMs).toBeGreaterThanOrEqual(remainingReservationMs);
    } finally {
      await Promise.all(pendingRequests);
    }
  });
});
