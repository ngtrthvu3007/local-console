type ResourceAddressParts = { module?: string; mode: string; type: string; name: string };

const DATA_MODE = "data";

const indexOf = (indexKey: string | number | undefined) => {
  if (indexKey === undefined) return "";

  return typeof indexKey === "number" ? `[${indexKey}]` : `[${JSON.stringify(indexKey)}]`;
};

export const addressOf = (
  { module, mode, type, name }: ResourceAddressParts,
  indexKey?: string | number,
) =>
  [module, mode === DATA_MODE ? DATA_MODE : undefined, type, name]
    .filter((part) => part !== undefined)
    .join(".") + indexOf(indexKey);
