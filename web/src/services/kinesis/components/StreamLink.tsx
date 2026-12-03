import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { useStreams } from "../hooks/useStreams.ts";
import { kinesisRoutes } from "@localconsole/core/kinesis";

// Looks up via the list, not DescribeStreamSummary: a missing stream returns 400 and logs a console error
export function StreamLink({ name }: { name: string }) {
  const streams = useStreams().data;
  const missing = streams !== undefined && !streams.some((stream) => stream.name === name);
  return <ReferenceLink name={name} href={kinesisRoutes.stream(name)} missing={missing} />;
}
