const GENERIC_ERROR_NAME = "Error";

// The SDK reports infrastructure failures (network, Floci down) only as "Deserialization error"
const NETWORK_FAILURE = /Failed to fetch|NetworkError|Load failed/;
const GATEWAY_STATUSES = new Set([502, 503, 504]);
const DESERIALIZATION_ERROR = "Deserialization error";

interface ErrorDetails {
  name?: string;
  message?: string;
  $metadata?: { httpStatusCode?: number };
  $response?: { statusCode?: number };
}

function infrastructureMessage(details: ErrorDetails, service: string): string | undefined {
  if (details.name === "TypeError" && NETWORK_FAILURE.test(details.message ?? "")) {
    return "Can't reach the console server.";
  }

  const status = details.$metadata?.httpStatusCode ?? details.$response?.statusCode;

  if (status && GATEWAY_STATUSES.has(status)) {
    return `${service} didn't answer (HTTP ${status}). Check that it's running.`;
  }

  if (details.message?.includes(DESERIALIZATION_ERROR)) {
    return `${service} sent an unexpected response${status ? ` (HTTP ${status})` : ""}.`;
  }

  return undefined;
}

export function errorMessage(error: unknown, service = "Floci"): string {
  const details = error as ErrorDetails;
  if (!details?.message) return String(error);
  const infrastructure = infrastructureMessage(details, service);
  if (infrastructure) return infrastructure;

  return details.name && details.name !== GENERIC_ERROR_NAME
    ? `${details.name}: ${details.message}`
    : details.message;
}
