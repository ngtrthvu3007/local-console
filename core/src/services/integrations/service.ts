import { bindClient } from "#shared/utils/bindClient.ts";
import { listBusSenders } from "./operations/busSenders.ts";
import { listSenders, type SenderServices } from "./operations/senders.ts";

// Gom nhiều service: ai đang gửi vào một resource qua cấu hình ở trang khác
export const createIntegrationsService = (services: SenderServices) =>
  bindClient(services, { listSenders, listBusSenders });
