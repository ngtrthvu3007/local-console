import { errorMessage } from "./errorMessage.ts";

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runEach<T>(
  items: readonly T[],
  nameOf: (item: T) => string,
  run: (item: T) => Promise<unknown>,
) {
  const failures: string[] = [];
  const unique = new Set(items);

  for (const item of unique) {
    try {
      await run(item);
    } catch (error) {
      failures.push(`${nameOf(item)}: ${errorMessage(error)}`);
    }
  }

  return { count: unique.size - failures.length, failures };
}
