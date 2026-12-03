interface InboxItem {
  Region: string;
  Timestamp: string;
}

// Timestamps have up to 9 fractional digits, so compare as numbers, not strings
export const sentAt = (item: Pick<InboxItem, "Timestamp">) => Date.parse(item.Timestamp);

// Floci's inboxes (SMS, mail) span all regions and return the oldest first
export const newestInRegion = <T extends InboxItem>(items: T[], region: string) =>
  items
    .filter((item) => item.Region === region)
    .sort((first, second) => sentAt(second) - sentAt(first));
