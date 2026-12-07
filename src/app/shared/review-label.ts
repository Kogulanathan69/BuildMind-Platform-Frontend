/** Server review states are upper snake case; show them as sentence case without inventing meanings. */
export function reviewLabel(value: string): string {
  const words = value.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
