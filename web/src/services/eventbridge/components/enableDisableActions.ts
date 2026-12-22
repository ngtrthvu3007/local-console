import type { BarAction } from "@shared/components/ActionBar.tsx";

export const enableDisableActions = (
  selectedCount: number,
  loading: boolean,
  setState: (enabled: boolean) => void,
): BarAction[] => [
  {
    id: "enable",
    text: "Enable",
    disabled: !selectedCount,
    loading,
    onClick: () => setState(true),
  },
  {
    id: "disable",
    text: "Disable",
    disabled: !selectedCount,
    loading,
    onClick: () => setState(false),
  },
];
