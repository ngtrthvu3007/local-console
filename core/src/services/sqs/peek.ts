import type { Message } from "@aws-sdk/client-sqs";
import { z } from "zod";
import { FLOCI_ENDPOINTS, flociUrl } from "#shared/floci/endpoints.ts";
import { fetchJson } from "#shared/http/fetchJson.ts";
import { AWS_TEST_CREDENTIALS } from "#shared/constants.ts";
import { PEEK_QUEUE_URL_PARAM, SIGNING_SERVICE } from "./constants.ts";

const ISO_DATE_LENGTH = 10; // "2026-11-17"
const DATE_SEPARATOR = /-/g;
// Floci doesn't check the signature, it only reads the region from Credential
const UNCHECKED_SIGNATURE = "unsigned";

// Floci-only endpoint with no SDK types, so validate the response here
const peekResultSchema = z.object({
  messages: z.array(z.looseObject({ MessageId: z.string(), Body: z.string() })).default([]),
});

// Without this header Floci looks in its default region → QueueDoesNotExist
export function peekAuthorization(region: string, now = new Date()) {
  const day = now.toISOString().slice(0, ISO_DATE_LENGTH).replace(DATE_SEPARATOR, "");
  const scope = `${AWS_TEST_CREDENTIALS.accessKeyId}/${day}/${region}/${SIGNING_SERVICE}/aws4_request`;
  return `AWS4-HMAC-SHA256 Credential=${scope}, SignedHeaders=host, Signature=${UNCHECKED_SIGNATURE}`;
}

export const peekUrl = (baseUrl: string, queueUrl: string) =>
  flociUrl(baseUrl, FLOCI_ENDPOINTS.sqsMessages, { [PEEK_QUEUE_URL_PARAM]: queueUrl });

// Sees in-flight messages too; doesn't change visibility or the receive count
export async function peekMessages(
  baseUrl: string,
  queueUrl: string,
  region: string,
): Promise<Message[]> {
  const result = await fetchJson<unknown>(peekUrl(baseUrl, queueUrl), {
    headers: { Authorization: peekAuthorization(region) },
  });

  return peekResultSchema.parse(result).messages;
}
