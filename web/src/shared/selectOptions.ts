/** Select options for plain strings; multiselect tokens show the label, so each needs one. */
export const textOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));
