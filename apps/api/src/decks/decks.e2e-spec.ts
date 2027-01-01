import { randomUUID } from "crypto";
import request = require("supertest");

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    "TEST_DATABASE_URL must point to a dedicated test database before running E2E tests."
  );
}

const databaseName = new URL(testDatabaseUrl).pathname.slice(1);
if (!databaseName.endsWith("_test")) {
  throw new Error(
    "E2E tests are restricted to a database whose name ends with _test."
  );
}

process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = "e2e-only-secret-that-is-long-enough-for-tests";

const { Test } = require("@nestjs/testing");
const { ValidationPipe } = require("@nestjs/common");
const { AppModule } = require("../app.module");
const { PrismaService } = require("../prisma/prisma.service");

describe("Decks (e2e)", () => {
  let app: any;
  let prisma: any;
  let accessToken: string;
  let secondAccessToken: string;
  let userId: string;
  let secondUserId: string;
  let cardId: string;
  let otherCardId: string;
  let printingId: string;
  let otherPrintingId: string;

  const suffix = randomUUID();
  const email = `decks-e2e-${suffix}@example.com`;
  const secondEmail = `decks-e2e-second-${suffix}@example.com`;
  const password = "E2E-test-password-123";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true
      })
    );
    await app.init();

    prisma = app.get(PrismaService);

    const firstCard = await prisma.card.create({
      data: {
        oracleId: randomUUID(),
        name: "E2E Deck Test Sol Ring",
        typeLine: "Artifact"
      }
    });
    cardId = firstCard.id;

    const secondCard = await prisma.card.create({
      data: {
        oracleId: randomUUID(),
        name: "E2E Deck Test Arcane Signet",
        typeLine: "Artifact"
      }
    });
    otherCardId = secondCard.id;

    const firstPrinting = await prisma.cardPrinting.create({
      data: {
        scryfallId: randomUUID(),
        cardId,
        setCode: "e2e",
        collectorNumber: `${suffix.slice(0, 8)}-1`
      }
    });
    printingId = firstPrinting.id;

    const secondPrinting = await prisma.cardPrinting.create({
      data: {
        scryfallId: randomUUID(),
        cardId: otherCardId,
        setCode: "e2e",
        collectorNumber: `${suffix.slice(0, 8)}-2`
      }
    });
    otherPrintingId = secondPrinting.id;

    const firstUser = await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({ email, password, displayName: "Deck E2E User" })
      .expect(201);
    userId = firstUser.body.user.id;
    accessToken = firstUser.body.accessToken;

    const secondUser = await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({
        email: secondEmail,
        password,
        displayName: "Second Deck E2E User"
      })
      .expect(201);
    secondUserId = secondUser.body.user.id;
    secondAccessToken = secondUser.body.accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      if (userId) {
        await prisma.user.deleteMany({ where: { id: userId } });
      }
      if (secondUserId) {
        await prisma.user.deleteMany({ where: { id: secondUserId } });
      }
      if (printingId || otherPrintingId) {
        await prisma.cardPrinting.deleteMany({
          where: { id: { in: [printingId, otherPrintingId].filter(Boolean) } }
        });
      }
      if (cardId || otherCardId) {
        await prisma.card.deleteMany({
          where: { id: { in: [cardId, otherCardId].filter(Boolean) } }
        });
      }
    }
    await app?.close();
  });

  const createDeck = async (token = accessToken, name = "E2E Commander Deck") => {
    const response = await request(app.getHttpServer())
      .post("/api/decks")
      .set("Authorization", `Bearer ${token}`)
      .send({ name, format: "COMMANDER" })
      .expect(201);

    return response.body;
  };

  it("rejects access to deck endpoints without a token", async () => {
    await request(app.getHttpServer()).get("/api/decks").expect(401);
    await request(app.getHttpServer())
      .post("/api/decks")
      .send({ name: "Unauthorized deck" })
      .expect(401);
  });

  it("creates, lists, reads, updates and deletes a deck", async () => {
    const created = await createDeck();
    expect(created.name).toBe("E2E Commander Deck");
    expect(created.format).toBe("COMMANDER");
    expect(created.cards).toEqual([]);

    const list = await request(app.getHttpServer())
      .get("/api/decks")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(list.body.some((deck: any) => deck.id === created.id)).toBe(true);

    const detail = await request(app.getHttpServer())
      .get(`/api/decks/${created.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(detail.body.id).toBe(created.id);

    const updated = await request(app.getHttpServer())
      .patch(`/api/decks/${created.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        name: "Updated E2E Deck",
        description: "Deck updated through HTTP",
        format: "MODERN"
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      name: "Updated E2E Deck",
      description: "Deck updated through HTTP",
      format: "MODERN"
    });

    await request(app.getHttpServer())
      .delete(`/api/decks/${created.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/decks/${created.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(404);
  });

  it("adds cards, increments quantities and supports separate boards", async () => {
    const deck = await createDeck();
    const first = await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, printingId, quantity: 2, board: "MAINBOARD" })
      .expect(201);
    expect(first.body.quantity).toBe(2);
    expect(first.body.printing.id).toBe(printingId);

    const incremented = await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, quantity: 1, board: "MAINBOARD" })
      .expect(201);
    expect(incremented.body.id).toBe(first.body.id);
    expect(incremented.body.quantity).toBe(3);

    const sideboard = await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, quantity: 1, board: "SIDEBOARD" })
      .expect(201);
    expect(sideboard.body.id).not.toBe(first.body.id);
    expect(sideboard.body.board).toBe("SIDEBOARD");

    const detail = await request(app.getHttpServer())
      .get(`/api/decks/${deck.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(detail.body.cards).toHaveLength(2);
    expect(detail.body._count.cards).toBe(2);
  });

  it("updates deck cards, clears printings and rejects board conflicts", async () => {
    const deck = await createDeck();
    const mainboard = await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, printingId, quantity: 2, board: "MAINBOARD" })
      .expect(201);

    const commander = await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, quantity: 1, board: "COMMANDER" })
      .expect(201);

    const conflict = await request(app.getHttpServer())
      .patch(`/api/decks/${deck.id}/cards/${mainboard.body.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ board: "COMMANDER" })
      .expect(409);
    expect(conflict.body.message).toContain("already exists");

    const updated = await request(app.getHttpServer())
      .patch(`/api/decks/${deck.id}/cards/${mainboard.body.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ quantity: 4, printingId: null })
      .expect(200);
    expect(updated.body.quantity).toBe(4);
    expect(updated.body.printingId).toBeNull();

    await request(app.getHttpServer())
      .delete(`/api/decks/${deck.id}/cards/${commander.body.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    const detail = await request(app.getHttpServer())
      .get(`/api/decks/${deck.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(detail.body.cards).toHaveLength(1);
    expect(detail.body.cards[0].id).toBe(mainboard.body.id);
  });

  it("returns deck composition statistics only to the deck owner", async () => {
    const deck = await createDeck();
    await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, quantity: 2, board: "MAINBOARD" })
      .expect(201);

    const stats = await request(app.getHttpServer())
      .get(`/api/decks/${deck.id}/stats`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(stats.body).toMatchObject({
      deckId: deck.id,
      totalCards: 2,
      mainDeckCards: 2,
      uniqueCardEntries: 1,
      boardTotals: { MAINBOARD: 2, SIDEBOARD: 0, COMMANDER: 0 },
      colorIdentityComplete: false
    });
    expect(stats.body.typeDistribution).toContainEqual({
      type: "artifacts",
      count: 2
    });
    expect(stats.body.manaCurve).toHaveLength(8);

    await request(app.getHttpServer())
      .get(`/api/decks/${deck.id}/stats`)
      .set("Authorization", `Bearer ${secondAccessToken}`)
      .expect(404);
  });

  it("rejects cards and printings that do not match", async () => {
    const deck = await createDeck();

    await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, printingId: otherPrintingId })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId: randomUUID() })
      .expect(404);
  });

  it("rejects invalid deck and deck-card payloads", async () => {
    await request(app.getHttpServer())
      .post("/api/decks")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ name: "Invalid format deck", format: "NOT_A_FORMAT" })
      .expect(400);

    const deck = await createDeck();

    await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, quantity: 0 })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ cardId, board: "INVALID_BOARD" })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/decks/${deck.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({})
      .expect(400);
  });

  it("does not expose or modify another user's deck", async () => {
    const deck = await createDeck(accessToken, "Private E2E Deck");

    await request(app.getHttpServer())
      .get(`/api/decks/${deck.id}`)
      .set("Authorization", `Bearer ${secondAccessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/decks/${deck.id}`)
      .set("Authorization", `Bearer ${secondAccessToken}`)
      .send({ name: "Attempted takeover" })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/decks/${deck.id}`)
      .set("Authorization", `Bearer ${secondAccessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/decks/${deck.id}/cards`)
      .set("Authorization", `Bearer ${secondAccessToken}`)
      .send({ cardId })
      .expect(404);

    const ownerView = await request(app.getHttpServer())
      .get(`/api/decks/${deck.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(ownerView.body.name).toBe("Private E2E Deck");
  });
});
