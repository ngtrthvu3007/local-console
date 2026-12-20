import { CopyButton } from "./CopyButton.tsx";

const COPY_COMMAND_LABEL = "Copy command";

export function TerminalBlock({
  code,
  copyLabel = COPY_COMMAND_LABEL,
  prompt = false,
  onCopy,
}: {
  code: string;
  copyLabel?: string;
  prompt?: boolean;
  onCopy?: () => void;
}) {
  return (
    <div className='console-command'>
      <code>
        {prompt && (
          <span className='console-command__prompt' aria-hidden>
            $
          </span>
        )}
        <span>{code}</span>
      </code>
      <CopyButton variant='icon' text={code} label={copyLabel} onCopy={onCopy} />
    </div>
  );
}
