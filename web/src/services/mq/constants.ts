export const RABBIT_API_PATH = "/api/mq";
export const DEFAULT_EXCHANGE_LABEL = "(AMQP default)";

// Floci doesn't report the broker port and doesn't always start at 5672, so no fixed number
export const HOST_PORT_HINT =
  "From your machine: localhost, on a port in 5672–5699 (management 15672–15699). Run docker ps to see each broker's port.";
