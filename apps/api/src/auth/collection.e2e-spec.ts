import { randomUUID } from "crypto";
import request = require("supertest");

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    "TEST_DATABASE_URL must point to a dedicated test database before running E2E tests."
  );
}

const databaseName = new URL(testDatabaseUrl).pathname.replace(/^\\//, "");
if (!databaseName.endsWith("_test")) {
  throw new Error(
    "E2E tests are restricted to a database whose name ends with _test."
  );
}

process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = "e2e-only-secret-that-is-long-enough-for-tests";

const { Test } = require("@nestjs/testing");
const { AppModule } = require("../app.module");
const { PrismaService } = require("../prisma/prisma.service");

describe("Authentication and collection (e2e)", () => {
  let app: any;
  let prisma: any;
  let accessToken: string;
  let secondAccessToken: string;
  let userId: string;
  let secondUserId: string;
  let printingId: string;
  let collectionItemId: string;

  const suffix = randomUUID();
  const email = `e2e-${suffix}@example.com`;
  const secondEmail = `e2e-second-${suffix}@example.com`;
  const password = "E2E-test-password-123";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new (require("@nestjs/common").ValidationPipe)({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true
      })
    );
    await app.init();

    prisma = app.get(PrismaService);

    const card = await prisma.card.create({
      data: {
        oracleId: randomUUID(),
        name: "E2E Test Sol Ring",
        typeLine: "Artifact"
      }
    });

    const printing = await prisma.cardPrinting.create({
      data: {
        scryfallId: randomUUID(),
        cardId: card.id,
        setCode: "e2e",
        collectorNumber: suffix.slice(0, 8)
      }
    });
    printingId = printing.id;
  });

  afterAll(async () => {
    if (prisma && userId) {
      await prisma.collectionItem.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    if (prisma && secondUserId) {
      await prisma.collectionItem.deleteMany({ where: { userId: secondUserId } });
      await prisma.user.deleteMany({ where: { id: secondUserId } });
    }
    if (prisma && printingId) {
      const printing = await prisma.cardPrinting.findUnique({
        where: { id: printingId },
        select: { cardId: true }
      });
      await prisma.cardPrinting.delete({ where: { id: printingId } });
      if (printing) {
        await prisma.card.delete({ where: { id: printing.cardId } });
      }
    }
    await app?.close();
  });

  it("registers a user and returns a JWT", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({ email, password, displayName: "E2E User" })
      .expect(201);

    expect(response.body.user.email).toBe(email);
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(response.body.accessToken).toEqual(expect.any(String));

    accessToken = response.body.accessToken;
    userId = response.body.user.id;
  });

  it("rejects duplicate registration and invalid credentials", async () => {
    await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({ email, password, displayName: "Duplicate User" })
      .expect(409);

    await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: "wrong-password" })
      .expect(401);
  });

  it("logs in and returns the authenticated profile", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password })
      .expect(201);

    expect(login.body.accessToken).toEqual(expect.any(String));

    const profile = await request(app.getHttpServer())
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${login.body.accessToken}`)
      .expect(200);

    expect(profile.body).toMatchObject({
      id: userId,
      email,
      displayName: "E2E User"
    });
  });

  it("rejects access to protected endpoints without a token", async () => {
    await request(app.getHttpServer()).get("/api/collection").expect(401);
    await request(app.getHttpServer()).get("/api/auth/me").expect(401);
  });

  it("creates a second user for ownership checks", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({
        email: secondEmail,
        password,
        displayName: "Second E2E User"
      })
      .expect(201);

    secondUserId = response.body.user.id;
    secondAccessToken = response.body.accessToken;
  });

  it("adds, lists, updates and deletes a collection item", async () => {
    const created = await request(app.getHttpServer())
      .post("/api/collection/items")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ printingId, quantity: 2 })
      .expect(201);

    collectionItemId = created.body.id;
    expect(created.body.quantity).toBe(2);
    expect(created.body.printing.card.name).toBe("E2E Test Sol Ring");

    const list = await request(app.getHttpServer())
      .get("/api/collection?search=Sol%20Ring&page=1&limit=10")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(list.body.pagination.total).toBe(1);
    expect(list.body.data[0].id).toBe(collectionItemId);

    const stats = await request(app.getHttpServer())
      .get("/api/collection/stats")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(stats.body.totalCards).toBe(2);
    expect(stats.body.uniqueItems).toBe(1);

    const updated = await request(app.getHttpServer())
      .patch(`/api/collection/items/${collectionItemId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ quantity: 3 })
      .expect(200);

    expect(updated.body.quantity).toBe(3);

    await request(app.getHttpServer())
      .delete(`/api/collection/items/${collectionItemId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/collection")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200)
      .then(response => expect(response.body.pagination.total).toBe(0));
  });

  it("does not expose one user's collection item to another user", async () => {
    const created = await request(app.getHttpServer())
      .post("/api/collection/items")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ printingId, quantity: 1 })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/collection/items/${created.body.id}`)
      .set("Authorization", `Bearer ${secondAccessToken}`)
      .send({ quantity: 5 })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/collection/items/${created.body.id}`)
      .set("Authorization", `Bearer ${secondAccessToken}`)
      .expect(404);
  });

  it("rejects invalid collection payloads", async () => {
    await request(app.getHttpServer())
      .post("/api/collection/items")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ printingId: "not-a-uuid", quantity: 0 })
      .expect(400);
  });
});
