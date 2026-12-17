import { z } from "zod";
import { nameText } from "#shared/validation/schemas.ts";
import {
  BROKER_NAME_MAX_LENGTH,
  BROKER_NAME_PATTERN,
  PASSWORD_FORBIDDEN_CHARACTERS,
  PASSWORD_LENGTH,
  PASSWORD_MIN_UNIQUE_CHARACTERS,
  RESERVED_QUEUE_PREFIX,
  RESERVED_USERNAME,
  USERNAME_LENGTH,
  USERNAME_PATTERN,
} from "./constants.ts";

const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_LENGTH.min, `Must be at least ${USERNAME_LENGTH.min} characters.`)
  .max(USERNAME_LENGTH.max, `Must be at most ${USERNAME_LENGTH.max} characters.`)
  .regex(USERNAME_PATTERN, "Use only letters, numbers, dots, hyphens, underscores and tildes.")
  .refine((name) => name !== RESERVED_USERNAME, `Can't be "${RESERVED_USERNAME}".`);

const passwordSchema = z
  .string()
  .min(PASSWORD_LENGTH.min, `Must be at least ${PASSWORD_LENGTH.min} characters.`)
  .max(PASSWORD_LENGTH.max, `Must be at most ${PASSWORD_LENGTH.max} characters.`)
  .refine(
    (password) => new Set(password).size >= PASSWORD_MIN_UNIQUE_CHARACTERS,
    `Use at least ${PASSWORD_MIN_UNIQUE_CHARACTERS} different characters.`,
  )
  .refine(
    (password) => !PASSWORD_FORBIDDEN_CHARACTERS.some((character) => password.includes(character)),
    `Can't contain ${PASSWORD_FORBIDDEN_CHARACTERS.join(" ")}.`,
  );

export const createBrokerSchema = z.object({
  name: nameText(
    "a broker name",
    BROKER_NAME_MAX_LENGTH,
    BROKER_NAME_PATTERN,
    "Use only letters, numbers, hyphens and underscores.",
  ),
  username: usernameSchema,
  password: passwordSchema,
});

export type CreateBrokerForm = z.input<typeof createBrokerSchema>;

// Login skips the password rules: RabbitMQ returns 401 for a wrong one
export const signInSchema = z.object({
  username: z.string().trim().min(1, "Enter the username."),
  password: z.string().min(1, "Enter the password."),
});

/** RabbitMQ answers a reserved name with 401, which reads as a wrong password. */
const queueName = z
  .string()
  .trim()
  .min(1, "Enter a queue name.")
  .refine(
    (name) => !name.startsWith(RESERVED_QUEUE_PREFIX),
    `Can't start with ${RESERVED_QUEUE_PREFIX}: RabbitMQ keeps that prefix for itself.`,
  );

export const createQueueSchema = z.object({
  name: queueName,
  durable: z.boolean(),
});

export const CREATE_QUEUE_DEFAULTS = { durable: true };

export const publishSchema = z.object({
  exchange: z.string().min(1, "Choose an exchange."),
  routingKey: z.string(),
  payload: z.string(),
});
