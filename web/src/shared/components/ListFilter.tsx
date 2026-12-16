import TextFilter, { type TextFilterProps } from "@cloudscape-design/components/text-filter";

interface Props extends Omit<
  TextFilterProps,
  "filteringPlaceholder" | "filteringAriaLabel" | "countText"
> {
  label: string;
  count?: number;
}

export const ListFilter = ({ label, count = 0, ...filterProps }: Props) => (
  <TextFilter
    {...filterProps}
    filteringPlaceholder={label}
    filteringAriaLabel={label}
    countText={`${count} matches`}
  />
);
