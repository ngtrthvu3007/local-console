import type { SESv2Client } from "@aws-sdk/client-sesv2";
import { bindClient } from "#shared/utils/bindClient.ts";
import { readEmail } from "./mailbox.ts";
import {
  addEventDestination,
  createConfigurationSet,
  deleteConfigurationSets,
  deleteEventDestination,
  listConfigurationSets,
  listEventDestinations,
  updateEventDestination,
} from "./operations/configurationSets.ts";
import {
  createIdentity,
  deleteIdentities,
  getIdentityConfigurationSet,
  listIdentities,
  setIdentityConfigurationSet,
} from "./operations/identities.ts";
import { sendEmail } from "./operations/emails.ts";
import { deleteEmails, listEmails } from "./operations/mailbox.ts";
import {
  createTemplate,
  deleteTemplates,
  getTemplate,
  listTemplates,
  renderTemplate,
  updateTemplate,
} from "./operations/templates.ts";

interface SesDeps {
  flociUrl: string;
  region: string;
}

export const createSesService = (ses: SESv2Client, deps: SesDeps) => ({
  ...bindClient(ses, {
    listIdentities,
    createIdentity,
    deleteIdentities,
    getIdentityConfigurationSet,
    setIdentityConfigurationSet,
    listTemplates,
    getTemplate,
    createTemplate,
    updateTemplate,
    renderTemplate,
    deleteTemplates,
    sendEmail,
    listConfigurationSets,
    listEventDestinations,
    createConfigurationSet,
    deleteConfigurationSets,
    addEventDestination,
    updateEventDestination,
    deleteEventDestination,
  }),
  listEmails: () => listEmails(deps.flociUrl, deps.region),
  readEmail,
  deleteEmails: (ids: readonly string[]) => deleteEmails(deps.flociUrl, ids),
});

export type SesService = ReturnType<typeof createSesService>;
