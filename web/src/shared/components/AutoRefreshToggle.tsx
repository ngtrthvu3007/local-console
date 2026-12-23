import Toggle from "@cloudscape-design/components/toggle";

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const AutoRefreshToggle = ({ checked, onChange }: Props) => (
  <Toggle checked={checked} onChange={({ detail }) => onChange(detail.checked)}>
    Auto refresh
  </Toggle>
);
