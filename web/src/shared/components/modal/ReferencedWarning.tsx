import Alert from "@cloudscape-design/components/alert";
import { LIST_SEPARATOR } from "@localconsole/core/shared";

export function ReferencedWarning({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <Alert type='warning'>
      SNS subscriptions, S3 notifications, EventBridge rules or schedules still point at{" "}
      {names.join(LIST_SEPARATOR)}. They stay in place but show as not found.
    </Alert>
  );
}
