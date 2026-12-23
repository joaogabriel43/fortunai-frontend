// Razao de contraste WCAG 2.x (SC 1.4.3) para os testes. Aceita '#RRGGBB' ou 'rgb(r, g, b)'
// (o formato que o getComputedStyle do jsdom devolve).
const canais = (cor) => {
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(cor)
  if (rgb) return rgb.slice(1, 4).map(Number)
  if (/^#[0-9A-F]{6}$/i.test(cor)) return [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16))
  throw new Error(`cor inesperada: ${cor}`)
}
const channel = (v) => {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
export const luminance = (cor) => {
  const [r, g, b] = canais(cor)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}
export const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
