interface ParseResult {
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}

export const issues = (result: ParseResult) =>
  result.error?.issues.map(({ path, message }) => ({ path: path.join("."), message })) ?? [];

export const firstMessage = (result: ParseResult) => result.error?.issues[0]?.message;
