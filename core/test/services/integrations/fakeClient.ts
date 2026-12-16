/** Paginators require a real SDK instance, so borrow the prototype and stub send by command name. */
export const fakeClient = <T extends object>(
  Client: { prototype: T },
  responses: Record<string, (input: never) => object>,
) =>
  Object.assign(Object.create(Client.prototype), {
    send: async (command: { constructor: { name: string }; input: never }) =>
      responses[command.constructor.name](command.input),
  }) as T;
