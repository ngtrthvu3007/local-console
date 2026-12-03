// Moving past either end returns the list unchanged
export function moveAt<T>(items: readonly T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (target < 0 || target >= items.length) return [...items];
  return items.with(index, items[target]).with(target, items[index]);
}
