import {
  HTML_PREVIEW_BACKGROUND,
  HTML_PREVIEW_BASE,
  HTML_PREVIEW_HEIGHT,
  HTML_PREVIEW_SANDBOX,
} from "../constants.ts";

// A sandboxed iframe can't be measured, so fixed height; white background because mail is designed for white
const frameStyle = {
  width: "100%",
  height: HTML_PREVIEW_HEIGHT,
  border: "none",
  background: HTML_PREVIEW_BACKGROUND,
} as const;

// App-generated HTML may contain scripts: no allow-scripts in the sandbox; links open in a new tab via <base>
export function HtmlPreview({ html, title }: { html: string; title: string }) {
  return (
    <iframe
      title={title}
      sandbox={HTML_PREVIEW_SANDBOX}
      srcDoc={HTML_PREVIEW_BASE + html}
      style={frameStyle}
    />
  );
}
