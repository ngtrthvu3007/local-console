import { S3VectorsClient } from "@aws-sdk/client-s3vectors";
import { createS3VectorsService } from "#services/s3vectors/index.ts";

type Input = Record<string, unknown>;
type Answers = Record<string, (input: Input) => unknown>;

// Answers by command name, like "ListIndexesCommand"; a command without an answer returns {}
export function fakeS3Vectors(answers: Answers) {
  const sent: { name: string; input: Input }[] = [];
  const client = new S3VectorsClient({ region: "us-east-1" });
  client.send = (async (command: { constructor: { name: string }; input: Input }) => {
    const { name } = command.constructor;
    sent.push({ name, input: command.input });
    return answers[name]?.(command.input) ?? {};
  }) as unknown as typeof client.send;

  return {
    service: createS3VectorsService(client),
    inputsOf: (name: string) => sent.filter((call) => call.name === name).map(({ input }) => input),
  };
}
