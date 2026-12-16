import { describe, expect, it } from "vitest";
import {
  BROKER_NAME_MAX_LENGTH,
  PASSWORD_FORBIDDEN_CHARACTERS,
  PASSWORD_LENGTH,
  PASSWORD_MIN_UNIQUE_CHARACTERS,
  RESERVED_USERNAME,
  USERNAME_LENGTH,
} from "#services/mq/constants.ts";
import {
  createBrokerSchema,
  createQueueSchema,
  publishSchema,
  signInSchema,
} from "#services/mq/schemas.ts";

const messagesOf = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message) ?? [];

const PASSWORD = "abcd".repeat(PASSWORD_LENGTH.min);

describe("createBrokerSchema", () => {
  const valid = { name: "orders-broker_1", username: "app.user_1~-", password: PASSWORD };
  const messages = (form: Partial<typeof valid>) =>
    messagesOf(createBrokerSchema.safeParse({ ...valid, ...form }));

  it("accepts a valid form, trimming the name and username but not the password", () => {
    expect(
      createBrokerSchema.parse({
        name: " orders-broker_1 ",
        username: " app.user_1~- ",
        password: ` ${PASSWORD} `,
      }),
    ).toEqual({ ...valid, password: ` ${PASSWORD} ` });
  });

  it("applies the broker name rules", () => {
    expect(messages({ name: "a".repeat(BROKER_NAME_MAX_LENGTH) })).toEqual([]);
    expect(messages({ name: " " })[0]).toBe("Enter a broker name.");
    expect(messages({ name: "a".repeat(BROKER_NAME_MAX_LENGTH + 1) })).toEqual([
      `Must be at most ${BROKER_NAME_MAX_LENGTH} characters.`,
    ]);
    for (const name of ["orders.broker", "orders broker"]) {
      expect(messages({ name }), name).toEqual([
        "Use only letters, numbers, hyphens and underscores.",
      ]);
    }
  });

  it("applies the username length limits after trimming", () => {
    expect(messages({ username: "a".repeat(USERNAME_LENGTH.min) })).toEqual([]);
    expect(messages({ username: "a".repeat(USERNAME_LENGTH.max) })).toEqual([]);
    expect(messages({ username: ` ${"a".repeat(USERNAME_LENGTH.min - 1)} ` })).toEqual([
      `Must be at least ${USERNAME_LENGTH.min} characters.`,
    ]);
    expect(messages({ username: "a".repeat(USERNAME_LENGTH.max + 1) })).toEqual([
      `Must be at most ${USERNAME_LENGTH.max} characters.`,
    ]);
  });

  it("allows only the characters RabbitMQ allows in a username", () => {
    for (const username of ["app user", "app@user", "app:user"]) {
      expect(messages({ username }), username).toEqual([
        "Use only letters, numbers, dots, hyphens, underscores and tildes.",
      ]);
    }
  });

  it("rejects the reserved guest username", () => {
    expect(messages({ username: RESERVED_USERNAME })).toEqual([`Can't be "${RESERVED_USERNAME}".`]);
    expect(messages({ username: ` ${RESERVED_USERNAME} ` })).toEqual([
      `Can't be "${RESERVED_USERNAME}".`,
    ]);
  });

  it("applies the password length limits", () => {
    const atMax = PASSWORD.repeat(PASSWORD_LENGTH.max).slice(0, PASSWORD_LENGTH.max);
    expect(messages({ password: atMax })).toEqual([]);
    expect(messages({ password: PASSWORD.slice(0, PASSWORD_LENGTH.min - 1) })).toEqual([
      `Must be at least ${PASSWORD_LENGTH.min} characters.`,
    ]);
    expect(messages({ password: `${atMax}a` })).toEqual([
      `Must be at most ${PASSWORD_LENGTH.max} characters.`,
    ]);
  });

  it("needs enough different characters in the password", () => {
    const unique = PASSWORD.slice(0, PASSWORD_MIN_UNIQUE_CHARACTERS);
    const tooFew = unique.slice(1);
    expect(messages({ password: unique.repeat(PASSWORD_LENGTH.min) })).toEqual([]);
    expect(messages({ password: tooFew.repeat(PASSWORD_LENGTH.min) })).toEqual([
      `Use at least ${PASSWORD_MIN_UNIQUE_CHARACTERS} different characters.`,
    ]);
  });

  it("rejects each character RabbitMQ can't take in a password", () => {
    for (const character of PASSWORD_FORBIDDEN_CHARACTERS) {
      expect(messages({ password: `${PASSWORD}${character}` }), character).toEqual([
        `Can't contain ${PASSWORD_FORBIDDEN_CHARACTERS.join(" ")}.`,
      ]);
    }
  });
});

describe("signInSchema", () => {
  const messages = (form: { username: string; password: string }) =>
    messagesOf(signInSchema.safeParse(form));

  it("skips the password rules and only needs both fields", () => {
    expect(signInSchema.parse({ username: " guest ", password: " " })).toEqual({
      username: "guest",
      password: " ",
    });
    expect(messages({ username: " ", password: "x" })).toEqual(["Enter the username."]);
    expect(messages({ username: "guest", password: "" })).toEqual(["Enter the password."]);
  });
});

describe("createQueueSchema", () => {
  it("needs a queue name and trims it", () => {
    expect(createQueueSchema.parse({ name: " orders ", durable: true })).toEqual({
      name: "orders",
      durable: true,
    });
    expect(messagesOf(createQueueSchema.safeParse({ name: " ", durable: false }))).toEqual([
      "Enter a queue name.",
    ]);
    expect(createQueueSchema.safeParse({ name: "orders" }).success).toBe(false);
  });

  it("rejects the prefix RabbitMQ answers as a wrong password", () => {
    expect(messagesOf(createQueueSchema.safeParse({ name: "amq.mine", durable: true }))).toEqual([
      "Can't start with amq.: RabbitMQ keeps that prefix for itself.",
    ]);
    expect(createQueueSchema.safeParse({ name: "amqp-jobs", durable: true }).success).toBe(true);
  });
});

describe("publishSchema", () => {
  it("needs an exchange but allows an empty routing key and payload", () => {
    const message = { exchange: "amq.direct", routingKey: "", payload: "" };
    expect(publishSchema.parse(message)).toEqual(message);
    expect(messagesOf(publishSchema.safeParse({ ...message, exchange: "" }))).toEqual([
      "Choose an exchange.",
    ]);
  });
});
