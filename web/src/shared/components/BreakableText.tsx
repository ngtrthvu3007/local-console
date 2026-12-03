import { Fragment } from "react";

const SEPARATOR = /([:/\-.])/;

export function BreakableText({ text }: { text: string }) {
  return (
    <>
      {text.split(SEPARATOR).map((part, index) => (
        <Fragment key={index}>
          {part}
          {SEPARATOR.test(part) && <wbr />}
        </Fragment>
      ))}
    </>
  );
}
