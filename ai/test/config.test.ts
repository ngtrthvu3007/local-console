import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";

describe("loadConfig", () => {
  it("listens on 127.0.0.1:3702 without settings", () => {
    expect(loadConfig({})).toEqual({ PORT: 3702, HOST: "127.0.0.1", AI_VERSION: "dev" });
  });

  it("reads PORT, HOST and AI_VERSION", () => {
    const environment = { PORT: "4000", HOST: "0.0.0.0", AI_VERSION: "1.4.0" };
    expect(loadConfig(environment)).toEqual({ ...environment, PORT: 4000 });
  });

  it.each(["0", "65536", "-1", "1.5", "abc", ""])("refuses PORT=%j and names it", (PORT) => {
    expect(() => loadConfig({ PORT })).toThrow(/^Invalid configuration:\n[\s\S]*PORT/);
  });

  // listen() takes an empty host as every interface
  it("refuses an empty HOST", () => {
    expect(() => loadConfig({ HOST: "" })).toThrow(/^Invalid configuration:\n[\s\S]*HOST/);
  });
});
