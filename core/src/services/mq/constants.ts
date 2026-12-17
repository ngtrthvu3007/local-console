import { MILLISECONDS_PER_SECOND } from "#shared/constants.ts";

// Floci only supports single-node RabbitMQ; version and instance type are labels Floci ignores
export const ENGINE_TYPE = "RABBITMQ";
export const ENGINE_LABEL = "RabbitMQ";
export const ENGINE_VERSION = "3.13";
export const HOST_INSTANCE_TYPE = "mq.t3.micro";
export const DEPLOYMENT_MODE = "SINGLE_INSTANCE";
// Group name follows the AWS pattern so it links to the CloudWatch Logs page
export const MQ_LOG_GROUP_PREFIX = "/aws/amazonmq/broker/";
export const brokerLogGroup = (brokerId: string) => `${MQ_LOG_GROUP_PREFIX}${brokerId}/general`;

export const BROKER_RUNNING = "RUNNING";
export const FAILED_STATES = ["CREATION_FAILED", "CRITICAL_ACTION_REQUIRED"];
export const BROKER_REFRESH_INTERVAL_MS = 2 * MILLISECONDS_PER_SECOND;
export const QUEUE_REFRESH_INTERVAL_MS = 5 * MILLISECONDS_PER_SECOND;

export const BROKER_NAME_MAX_LENGTH = 50;
export const BROKER_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;
export const USERNAME_LENGTH = { min: 2, max: 100 };
export const USERNAME_PATTERN = /^[A-Za-z0-9._~-]+$/;
export const RESERVED_USERNAME = "guest";
export const PASSWORD_LENGTH = { min: 12, max: 250 };
export const PASSWORD_MIN_UNIQUE_CHARACTERS = 4;
export const PASSWORD_FORBIDDEN_CHARACTERS = [",", ":", "="];

export const RESERVED_QUEUE_PREFIX = "amq.";

/** Floci doesn't report the broker's port on the host, and it isn't always the first one. */
export const HOST_PORT_HINT =
  "From your machine: localhost, on a port in 5672–5699 (management 15672–15699). Run docker ps to see each broker's port.";
export const COMPOSE_NOTE = "For apps in the same docker compose as Floci.";
export const PASSWORD_NOTE =
  "AWS doesn't return the password later. Keep it for your app's settings.";
export const REBOOT_NOTE =
  "Floci reports success but doesn't restart the broker, so apps stay connected.";
export const DELETE_BROKERS_NOTE = "Every queue and message in these brokers is deleted.";
