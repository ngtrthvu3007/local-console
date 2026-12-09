import { describe, expect, it } from "vitest";
import { isErrorLine, logMessageText, trailingJson } from "#services/logs/format.ts";

const INVOKE_ERROR = "2026-12-08T00:00:00.000Z\tabc-123\tERROR\tInvoke Error \t";

describe("logMessageText", () => {
  it("keeps line breaks of a log message and drops trailing whitespace", () => {
    expect(logMessageText("a\r\nb\rc\n")).toBe("a\nb\nc");
    expect(logMessageText(undefined)).toBe("");
  });
});

describe("isErrorLine", () => {
  it("matches errors, tracebacks and exceptions", () => {
    expect(isErrorLine(`${INVOKE_ERROR}{"errorType":"Error"}`)).toBe(true);
    expect(isErrorLine("Traceback (most recent call last):")).toBe(true);
    expect(isErrorLine("java.lang.IllegalStateException: x")).toBe(true);
    expect(isErrorLine('[ERROR] x {"error":1}')).toBe(true);
  });

  it("matches JSON logs whose level is ERROR", () => {
    expect(isErrorLine('{"level":"ERROR","message":"x"}')).toBe(true);
    expect(isErrorLine('{"level":"error"}')).toBe(true);
    expect(isErrorLine('{"level":"INFO","message":"error"}')).toBe(false);
  });

  it("ignores error words inside trailing JSON and inside other words", () => {
    expect(isErrorLine('INFO {"error":"none"}')).toBe(false);
    expect(isErrorLine('INFO {"status":"ERROR"}')).toBe(false);
    expect(isErrorLine("terrors")).toBe(false);
  });
});

describe("trailingJson", () => {
  it("splits the text before JSON at the end of the line", () => {
    expect(trailingJson(`${INVOKE_ERROR}{"errorType":"Error"}`)).toEqual({
      text: "2026-12-08T00:00:00.000Z\tabc-123\tERROR\tInvoke Error",
      json: { errorType: "Error" },
    });
    expect(trailingJson('{"a":{"b":2}}')).toEqual({ text: "", json: { a: { b: 2 } } });
    expect(trailingJson("list [1,2]")).toEqual({ text: "list", json: [1, 2] });
    expect(trailingJson('[INFO] [req-1] {"a":1}')).toEqual({
      text: "[INFO] [req-1]",
      json: { a: 1 },
    });
  });

  it("returns undefined without JSON at the end", () => {
    expect(trailingJson("plain line")).toBeUndefined();
    expect(trailingJson("a {broken")).toBeUndefined();
    expect(trailingJson('x {"a":1} y')).toBeUndefined();
  });
});
