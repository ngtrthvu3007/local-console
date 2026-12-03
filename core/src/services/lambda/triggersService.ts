import { bindClient } from "#shared/utils/bindClient.ts";
import {
  addTrigger,
  deleteTrigger,
  listTriggers,
  type TriggerServices,
} from "./operations/triggers.ts";

// Kept out of LambdaService because the aggregated services depend on Lambda
export const createLambdaTriggersService = (services: TriggerServices) =>
  bindClient(services, { listTriggers, addTrigger, deleteTrigger });
