import type { ReactNode } from "react";
import Box from "@cloudscape-design/components/box";

const figureStyle = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } as const;

// Box resets font weight, hence fontWeight on FigureHeader
export const Figure = ({ children }: { children: ReactNode }) => (
  <Box textAlign='right'>
    <span style={figureStyle}>{children}</span>
  </Box>
);

export const FigureHeader = ({ children }: { children: ReactNode }) => (
  <Box textAlign='right' fontWeight='bold' color='inherit'>
    {children}
  </Box>
);
