export enum SimplifiedView {
  Circle = 'circle',
}

export function isSimplifiedView(value: unknown): value is SimplifiedView {
  return Object.values(SimplifiedView).includes(value as SimplifiedView);
}
