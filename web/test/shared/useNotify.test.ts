import { expect, it, vi } from "vitest";
import {
  notifyError,
  notifyInfo,
  setLiveMessage,
  useNotifications,
} from "../../src/shared/hooks/useNotify.ts";

vi.mock("react", () => ({
  useSyncExternalStore: <T>(_subscribe: unknown, getSnapshot: () => T) => getSnapshot(),
}));

it("puts the newest message first and keeps a live message in its place", () => {
  notifyInfo("first");
  setLiveMessage("upload", { type: "info", content: "10%" });
  notifyError(new Error("last"));
  setLiveMessage("upload", { type: "info", content: "90%" });

  expect(useNotifications().map(({ content }) => content)).toEqual(["last", "90%", "first"]);
});
