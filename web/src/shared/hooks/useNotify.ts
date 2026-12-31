import type { ReactNode } from "react";
import type { FlashbarProps } from "@cloudscape-design/components/flashbar";
import { SUCCESS_MESSAGE_LIFETIME_MS } from "../constants.ts";
import { pluralize, errorMessage } from "@localconsole/core/shared";
import { createStore } from "../store.ts";

type Message = FlashbarProps.MessageDefinition & { id: string };

const FAILURE_PREVIEW_COUNT = 5;

// Newest first: a stacked Flashbar shows the first item on top and hides the rest behind it
const store = createStore<Message[]>([]);
let nextMessageId = 0;

function notify(message: Omit<Message, "id" | "dismissible" | "onDismiss">) {
  const id = String(nextMessageId++);
  const remove = () => store.set(store.get().filter((existing) => existing.id !== id));
  store.set([
    {
      ...message,
      id,
      dismissible: true,
      dismissLabel: "Dismiss notification",
      onDismiss: remove,
    },
    ...store.get(),
  ]);
  if (message.type === "success") setTimeout(remove, SUCCESS_MESSAGE_LIFETIME_MS);
}

export const notifySuccess = (content: string, action?: ReactNode) =>
  notify({ type: "success", content, action });

export function setLiveMessage(id: string, message: Omit<Message, "id"> | null) {
  const messages = store.get();
  if (!message) return store.set(messages.filter((existing) => existing.id !== id));
  const live = { ...message, id };
  const exists = messages.some((existing) => existing.id === id);

  store.set(
    exists
      ? messages.map((existing) => (existing.id === id ? live : existing))
      : [live, ...messages],
  );
}

export const notifyInfo = (content: string) => notify({ type: "info", content });

export const notifyError = (error: unknown, header?: string) =>
  notify({ type: "error", header, content: errorMessage(error) });

export function notifyBulkResult(doneMessage: string, failures: string[]) {
  if (!failures.length) return notifySuccess(doneMessage);

  notify({
    type: "warning",
    header: `${doneMessage}, ${pluralize(failures.length, "item")} failed`,
    content: failures.slice(0, FAILURE_PREVIEW_COUNT).join("\n"),
  });
}

const dismissErrors = () => store.set(store.get().filter((message) => message.type !== "error"));

export function notifyOutcome<TResult>(options: {
  success: string | ((result: TResult) => string);
  successAction?: ReactNode | ((result: TResult) => ReactNode);
  errorHeader: string;
  then?: (result: TResult) => void;
}) {
  return {
    onSuccess: (result: TResult) => {
      dismissErrors();

      notifySuccess(
        typeof options.success === "function" ? options.success(result) : options.success,
        typeof options.successAction === "function"
          ? options.successAction(result)
          : options.successAction,
      );

      options.then?.(result);
    },
    onError: (error: unknown) => notifyError(error, options.errorHeader),
  };
}

export function notifyBulkOutcome<TResult extends { failures: string[] }>(options: {
  success: (result: TResult) => string;
  errorHeader: string;
  then?: (result: TResult) => void;
}) {
  return {
    onSuccess: (result: TResult) => {
      dismissErrors();
      notifyBulkResult(options.success(result), result.failures);
      options.then?.(result);
    },
    onError: (error: unknown) => notifyError(error, options.errorHeader),
  };
}

export const useNotifications = store.use;
