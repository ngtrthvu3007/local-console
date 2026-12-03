type WithoutClient<F> = F extends (client: never, ...args: infer A) => infer R
  ? (...args: A) => R
  : never;

// Facade service: operation (client, ...args) thành method (...args) đã gắn sẵn client
export const bindClient = <C, F extends Record<string, (client: C, ...args: never[]) => unknown>>(
  client: C,
  operations: F,
) =>
  Object.fromEntries(
    Object.entries(operations).map(([name, operation]) => [
      name,
      (...args: never[]) => operation(client, ...args),
    ]),
  ) as { [K in keyof F]: WithoutClient<F[K]> };
