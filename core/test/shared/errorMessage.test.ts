import { describe, expect, it } from "vitest";
import { errorMessage } from "#shared/utils/errorMessage.ts";

describe("errorMessage", () => {
  it("keeps AWS errors as they are", () => {
    const error = Object.assign(new Error("Queue does not exist"), {
      name: "QueueDoesNotExist",
      $metadata: { httpStatusCode: 400 },
    });
    expect(errorMessage(error)).toBe("QueueDoesNotExist: Queue does not exist");
  });

  it("explains a proxy that can't reach Floci instead of the SDK parsing error", () => {
    const error = Object.assign(
      new Error("DOMParser XML parsing error. Deserialization error: …"),
      {
        $metadata: { httpStatusCode: 502 },
      },
    );
    expect(errorMessage(error)).toBe("Floci didn't answer (HTTP 502). Check that it's running.");
  });

  it.each([502, 503, 504])("names the service that didn't answer with HTTP %i", (status) => {
    const error = Object.assign(new Error("Bad gateway"), {
      $metadata: { httpStatusCode: status },
    });
    expect(errorMessage(error)).toBe(
      `Floci didn't answer (HTTP ${status}). Check that it's running.`,
    );
    expect(errorMessage(error, "The AI service")).toBe(
      `The AI service didn't answer (HTTP ${status}). Check that it's running.`,
    );
  });

  it("names the service that sent an unreadable response", () => {
    const error = new Error("Deserialization error: …");
    expect(errorMessage(error)).toBe("Floci sent an unexpected response.");
    expect(errorMessage(error, "The AI service")).toBe(
      "The AI service sent an unexpected response.",
    );
  });

  it("explains a browser that can't reach the console server", () => {
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe("Can't reach the console server.");
  });
});
