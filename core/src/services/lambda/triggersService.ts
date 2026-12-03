import { bindClient } from "#shared/utils/bindClient.ts";
import {
  addTrigger,
  deleteTrigger,
  listTriggers,
  type TriggerServices,
} from "./operations/triggers.ts";

// Tab Triggers của Lambda gom nhiều service. Tách khỏi LambdaService vì các service đó phụ thuộc Lambda
export const createLambdaTriggersService = (services: TriggerServices) =>
  bindClient(services, { listTriggers, addTrigger, deleteTrigger });
