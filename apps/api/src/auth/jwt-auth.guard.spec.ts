import {
  ExecutionContext,
  UnauthorizedException
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AuthenticatedRequest, JwtAuthGuard } from "./jwt-auth.guard";

describe("JwtAuthGuard", () => {
  const jwtMock = {
    verifyAsync: jest.fn()
  };

  let guard: JwtAuthGuard;
  let request: Partial<AuthenticatedRequest>;

  const createContext = () =>
    ({
      switchToHttp: () => ({
        getRequest: () => request
      })
    }) as ExecutionContext;

  beforeEach(() => {
    jest.resetAllMocks();
    guard = new JwtAuthGuard(jwtMock as unknown as JwtService);
    request = { headers: {} } as Partial<AuthenticatedRequest>;
  });

  it("rejects requests without an authorization header", async () => {
    await expect(guard.canActivate(createContext())).rejects.toBeInstanceOf(
      UnauthorizedException
    );
    expect(jwtMock.verifyAsync).not.toHaveBeenCalled();
  });

  it("rejects authorization schemes other than Bearer", async () => {
    request.headers = { authorization: "Basic token-value" } as never;

    await expect(guard.canActivate(createContext())).rejects.toBeInstanceOf(
      UnauthorizedException
    );
    expect(jwtMock.verifyAsync).not.toHaveBeenCalled();
  });

  it("validates the token and attaches the authenticated user to the request", async () => {
    request.headers = { authorization: "Bearer valid-token" } as never;
    jwtMock.verifyAsync.mockResolvedValue({
      sub: "user-1",
      email: "joao@example.com"
    });

    await expect(guard.canActivate(createContext())).resolves.toBe(true);
    expect(jwtMock.verifyAsync).toHaveBeenCalledWith("valid-token");
    expect(request.user).toEqual({
      userId: "user-1",
      email: "joao@example.com"
    });
  });

  it("rejects invalid tokens and tokens without required claims", async () => {
    request.headers = { authorization: "Bearer invalid-token" } as never;
    jwtMock.verifyAsync.mockRejectedValue(new Error("Invalid token"));

    await expect(guard.canActivate(createContext())).rejects.toBeInstanceOf(
      UnauthorizedException
    );

    jwtMock.verifyAsync.mockResolvedValue({ sub: "user-1" });
    await expect(guard.canActivate(createContext())).rejects.toBeInstanceOf(
      UnauthorizedException
    );
  });
});
