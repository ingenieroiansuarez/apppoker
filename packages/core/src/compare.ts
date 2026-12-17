/** Comparador de textos por código UTF-16, estable entre plataformas (no depende del idioma). */
export function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
