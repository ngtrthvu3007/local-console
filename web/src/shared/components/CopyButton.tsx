import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { COPY_TEXTS } from "../constants.ts";
import { BreakableText } from "./BreakableText.tsx";

interface Props {
  text?: string;
  label?: string;
  variant?: "button" | "icon" | "inline";
  /** Fired on click: CopyToClipboard has no copy event. */
  onCopy?: () => void;
}

export function CopyButton({ text, label = COPY_TEXTS.copy, variant = "button", onCopy }: Props) {
  return (
    <span onClickCapture={onCopy}>
      <CopyToClipboard
        variant={variant}
        textToCopy={text ?? ""}
        textToDisplay={variant === "inline" && text ? <BreakableText text={text} /> : undefined}
        copyButtonText={label}
        copySuccessText={COPY_TEXTS.copied}
        copyErrorText={COPY_TEXTS.failed}
        disabled={!text}
      />
    </span>
  );
}

export const copyable = (text?: string) =>
  text ? <CopyButton variant='inline' text={text} label={text} /> : NOT_AVAILABLE;
