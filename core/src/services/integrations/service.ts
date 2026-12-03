import { bindClient } from "#shared/utils/bindClient.ts";
import { listBusSenders } from "./operations/busSenders.ts";
import { listSenders, type SenderServices } from "./operations/senders.ts";

export const createIntegrationsService = (services: SenderServices) =>
  bindClient(services, { listSenders, listBusSenders });
