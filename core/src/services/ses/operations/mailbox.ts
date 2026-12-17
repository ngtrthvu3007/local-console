import { FLOCI_ENDPOINTS, flociUrl } from "#shared/floci/endpoints.ts";
import { fetchJson } from "#shared/http/fetchJson.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { MAILBOX_ID_PARAM } from "#services/ses/constants.ts";
import { newestInRegion } from "#shared/floci/inbox.ts";
import { mailboxSchema } from "#services/ses/mailbox.ts";

const EMAIL_WITHOUT_ID = "Email";
const MISSING_ID_FAILURE = "no id, not deleted";

// Floci's mailbox spans all regions
export async function listEmails(baseUrl: string, region: string) {
  const body = mailboxSchema.parse(
    await fetchJson<unknown>(flociUrl(baseUrl, FLOCI_ENDPOINTS.sesMailbox)),
  );
  return newestInRegion(body.messages, region);
}

export const deleteEmails = (baseUrl: string, ids: readonly string[]) =>
  runEach(
    ids,
    (id) => id || EMAIL_WITHOUT_ID,
    async (id) => {
      // DELETE without an id deletes mail in every region: never send an empty id
      if (!id.trim()) throw new Error(MISSING_ID_FAILURE);
      await fetchJson(flociUrl(baseUrl, FLOCI_ENDPOINTS.sesMailbox, { [MAILBOX_ID_PARAM]: id }), {
        method: "DELETE",
      });
    },
  );
