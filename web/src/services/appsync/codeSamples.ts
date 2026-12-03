import { lines } from "@localconsole/core/shared";
import { literal, type CodeSample } from "@shared/codeSamples.ts";
import { AUTH_TYPES, type AuthType } from "@localconsole/core/appsync";

const SAMPLE_QUERY = "query { __typename }";
const API_KEY_PLACEHOLDER = "YOUR_API_KEY";
const TOKEN_PLACEHOLDER = "YOUR_ID_TOKEN";
const TOKEN_NOTE =
  "ID token of a signed-in user (Cognito InitiateAuth, see the app client's Connect card)";
const IAM_NOTE =
  "Sign the request with SigV4 (service appsync), e.g. with @smithy/signature-v4 or requests-aws4auth";

interface SampleInput {
  endpoint: string;
  authType?: AuthType;
  apiKey?: string;
}

// Header follows the API's auth: API key, else Cognito Bearer (Floci only accepts Bearer); IAM-only gets a note, not signing code
function authHeader({ authType, apiKey }: SampleInput) {
  if (authType === AUTH_TYPES.apiKey) {
    const key = literal(apiKey ?? API_KEY_PLACEHOLDER);
    return { node: [`    "x-api-key": ${key},`], python: [`"x-api-key": ${key}`], note: [] };
  }
  if (authType === AUTH_TYPES.cognito) {
    const bearer = literal(`Bearer ${TOKEN_PLACEHOLDER}`);
    return {
      node: [`    authorization: ${bearer},`],
      python: [`"authorization": ${bearer}`],
      note: [TOKEN_NOTE],
    };
  }
  return { node: [], python: [], note: [IAM_NOTE] };
}

export function apiSample(input: SampleInput): CodeSample {
  const header = authHeader(input);
  const endpoint = literal(input.endpoint);
  const query = literal(SAMPLE_QUERY);

  return {
    node: lines(
      ...header.note.map((note) => `// ${note}`),
      `const response = await fetch(${endpoint}, {`,
      '  method: "POST",',
      "  headers: {",
      '    "content-type": "application/json",',
      ...header.node,
      "  },",
      `  body: JSON.stringify({ query: ${query} }),`,
      "});",
      "console.log(await response.json());",
    ),
    python: lines(
      ...header.note.map((note) => `# ${note}`),
      "import requests",
      "",
      "response = requests.post(",
      `    ${endpoint},`,
      `    headers={${header.python.join(", ")}},`,
      `    json={"query": ${query}},`,
      ")",
      "print(response.json())",
    ),
  };
}
