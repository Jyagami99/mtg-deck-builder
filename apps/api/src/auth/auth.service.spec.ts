import {
  ConflictException,
  UnauthorizedException
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Prisma } from "@prisma/client";
import * as argon2 from "argon2";
import { PrismaService } from "../prisma/prisma.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { AuthService } from "./auth.service";

jest.mock("argon2", () => ({
  hash: jest.fn(),
  verify: jest.fn()
}));

describe("AuthService", () => {
  const user = {
    id: "user-1",
    email: "joao@example.com",
    displayName: "João",
    createdAt: new Date("2027-01-01T00:00:00.000Z"),
    passwordHash: "hashed-password"
  };

  const prismaMock = {
    user: {
      create: jest.fn(),
      findUnique: jest.fn()
    }
  };

  const jwtMock = {
    signAsync: jest.fn()
  };

  let service: AuthService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new AuthService(
      prismaMock as unknown as PrismaService,
      jwtMock as unknown as JwtService
    );
  });

  describe("register", () => {
    it("normalizes user fields, hashes the password and returns an access token", async () => {
      (argon2.hash as jest.Mock).mockResolvedValue("hashed-password");
      prismaMock.user.create.mockResolvedValue({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        createdAt: user.createdAt
      });
      jwtMock.signAsync.mockResolvedValue("signed-token");

      const dto = {
        email: "  JOAO@EXAMPLE.COM ",
        password: "a-strong-password",
        displayName: "  João  "
      } as RegisterDto;

      await expect(service.register(dto)).resolves.toEqual({
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          createdAt: user.createdAt
        },
        accessToken: "signed-token"
      });

      expect(argon2.hash).toHaveBeenCalledWith(dto.password);
      expect(prismaMock.user.create).toHaveBeenCalledWith({
        data: {
          email: "joao@example.com",
          passwordHash: "hashed-password",
          displayName: "João"
        },
        select: {
          id: true,
          email: true,
          displayName: true,
          createdAt: true
        }
      });
      expect(jwtMock.signAsync).toHaveBeenCalledWith({
        sub: user.id,
        email: user.email
      });
    });

    it("throws ConflictException when the email is already registered", async () => {
      (argon2.hash as jest.Mock).mockResolvedValue("hashed-password");
      prismaMock.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "6.19.0"
        })
      );

      await expect(
        service.register({
          email: user.email,
          password: "a-strong-password",
          displayName: user.displayName
        } as RegisterDto)
      ).rejects.toBeInstanceOf(ConflictException);

      expect(jwtMock.signAsync).not.toHaveBeenCalled();
    });
  });

  describe("login", () => {
    const dto = {
      email: " JOAO@EXAMPLE.COM ",
      password: "a-strong-password"
    } as LoginDto;

    it("authenticates valid credentials and returns a signed token", async () => {
      prismaMock.user.findUnique.mockResolvedValue(user);
      (argon2.verify as jest.Mock).mockResolvedValue(true);
      jwtMock.signAsync.mockResolvedValue("signed-token");

      await expect(service.login(dto)).resolves.toEqual({
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          createdAt: user.createdAt
        },
        accessToken: "signed-token"
      });

      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { email: "joao@example.com" }
      });
      expect(argon2.verify).toHaveBeenCalledWith(
        user.passwordHash,
        dto.password
      );
      expect(jwtMock.signAsync).toHaveBeenCalledWith({
        sub: user.id,
        email: user.email
      });
    });

    it("rejects an unknown email", async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(service.login(dto)).rejects.toBeInstanceOf(
        UnauthorizedException
      );

      expect(argon2.verify).not.toHaveBeenCalled();
      expect(jwtMock.signAsync).not.toHaveBeenCalled();
    });

    it("rejects an incorrect password", async () => {
      prismaMock.user.findUnique.mockResolvedValue(user);
      (argon2.verify as jest.Mock).mockResolvedValue(false);

      await expect(service.login(dto)).rejects.toBeInstanceOf(
        UnauthorizedException
      );

      expect(jwtMock.signAsync).not.toHaveBeenCalled();
    });
  });

  describe("getProfile", () => {
    it("returns the public profile fields", async () => {
      const profile = {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        createdAt: user.createdAt
      };
      prismaMock.user.findUnique.mockResolvedValue(profile);

      await expect(service.getProfile(user.id)).resolves.toEqual(profile);
      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { id: user.id },
        select: {
          id: true,
          email: true,
          displayName: true,
          createdAt: true
        }
      });
    });

    it("rejects when the account no longer exists", async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(service.getProfile(user.id)).rejects.toBeInstanceOf(
        UnauthorizedException
      );
    });
  });
});
