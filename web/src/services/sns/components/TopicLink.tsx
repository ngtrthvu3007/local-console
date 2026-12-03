import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { useTopicExists } from "../hooks/useTopics.ts";
import { snsRoutes } from "@localconsole/core/sns";

export function TopicLink({ name }: { name: string }) {
  const exists = useTopicExists(name).data;
  return <ReferenceLink name={name} href={snsRoutes.topic(name)} missing={exists === false} />;
}
