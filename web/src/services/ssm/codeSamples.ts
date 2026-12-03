import { lines } from "@localconsole/core/shared";
import { literal, NODE_AWS_NOTE, PYTHON_AWS_NOTE, type CodeSample } from "@shared/codeSamples.ts";
import { SECURE_STRING, STRING_LIST } from "@localconsole/core/ssm";

const LIST_SEPARATOR = literal(",");

// SecureString needs WithDecryption (Floci returns plaintext without it, AWS doesn't); StringList splits on commas
export function parameterSample(name: string, type?: string): CodeSample {
  const secure = type === SECURE_STRING;
  const list = type === STRING_LIST;

  return {
    node: lines(
      NODE_AWS_NOTE,
      'import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";',
      "",
      "const ssm = new SSMClient({});",
      "const { Parameter } = await ssm.send(new GetParameterCommand({",
      `  Name: ${literal(name)},`,
      ...(secure ? ["  WithDecryption: true,"] : []),
      "}));",
      list
        ? `console.log(Parameter.Value.split(${LIST_SEPARATOR}));`
        : "console.log(Parameter.Value);",
    ),
    python: lines(
      PYTHON_AWS_NOTE,
      "import boto3",
      "",
      'ssm = boto3.client("ssm")',
      `parameter = ssm.get_parameter(Name=${literal(name)}${secure ? ", WithDecryption=True" : ""})`,
      list
        ? `print(parameter["Parameter"]["Value"].split(${LIST_SEPARATOR}))`
        : 'print(parameter["Parameter"]["Value"])',
    ),
  };
}
