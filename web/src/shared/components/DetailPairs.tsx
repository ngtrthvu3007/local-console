import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";

interface Props {
  /** ARNs, URLs and other long identifiers: each gets a full-width row, since a column would break them early. */
  wideItems: readonly KeyValuePairsProps.Item[];
  items: readonly KeyValuePairsProps.Item[];
  columns: number;
}

export const DetailPairs = ({ wideItems, items, columns }: Props) => (
  <SpaceBetween size='l'>
    <KeyValuePairs items={wideItems} />
    <KeyValuePairs columns={columns} items={items} />
  </SpaceBetween>
);
