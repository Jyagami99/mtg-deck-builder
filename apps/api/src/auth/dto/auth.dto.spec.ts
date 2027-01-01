import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { LoginDto } from "./login.dto";
import { RegisterDto } from "./register.dto";

describe("Authentication DTO validation", () => {
  it("accepts a valid registration payload", async () => {
    const dto = plainToInstance(RegisterDto, {
      email: "joao@example.com",
      password: "a-strong-password",
      displayName: "João Marcelo"
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each(["invalid-email", ""])(
    "rejects an invalid registration email: %s",
    async email => {
      const dto = plainToInstance(RegisterDto, {
        email,
        password: "a-strong-password",
        displayName: "João Marcelo"
      });

      const errors = await validate(dto);
      expect(errors.some(error => error.property === "email")).toBe(true);
    }
  );

  it.each(["short", "x".repeat(129)])(
    "rejects a registration password outside the allowed length",
    async password => {
      const dto = plainToInstance(RegisterDto, {
        email: "joao@example.com",
        password,
        displayName: "João Marcelo"
      });

      const errors = await validate(dto);
      expect(errors.some(error => error.property === "password")).toBe(true);
    }
  );

  it("rejects a display name shorter than two characters", async () => {
    const dto = plainToInstance(RegisterDto, {
      email: "joao@example.com",
      password: "a-strong-password",
      displayName: "J"
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "displayName")).toBe(true);
  });

  it("accepts a valid login payload", async () => {
    const dto = plainToInstance(LoginDto, {
      email: "joao@example.com",
      password: "password"
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it("rejects a login payload with an empty password", async () => {
    const dto = plainToInstance(LoginDto, {
      email: "joao@example.com",
      password: ""
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "password")).toBe(true);
  });
});
