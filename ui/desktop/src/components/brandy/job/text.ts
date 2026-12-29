export const folderName = (dir: string) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

export function share(part: number, whole: number): string {
  const percent = Math.round((part / whole) * 100);
  return percent === 0 && part > 0 ? 'Under 1%' : `${percent}%`;
}

export function costText(cost: number | null | undefined): string {
  if (cost == null) return 'Not known for this model';
  return cost > 0 && cost < 0.01 ? 'Under $0.01' : `$${cost.toFixed(2)}`;
}
