/**
 * Informe de estadísticas en HTML para exportarlo a PDF (§8.8, `expo-print`). Los textos llegan
 * ya traducidos desde el ViewModel; aquí solo se componen y se escapan.
 */

export interface SeccionInforme {
  titulo: string;
  filas: readonly (readonly [string, string])[];
}

export interface Informe {
  titulo: string;
  subtitulo: string;
  secciones: readonly SeccionInforme[];
  pie: string;
}

const ENTIDADES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ENTIDADES[c] ?? c);
}

export function informeHtml(informe: Informe): string {
  const e = escaparHtml;
  const secciones = informe.secciones
    .filter((s) => s.filas.length > 0)
    .map(
      (s) =>
        `<h2>${e(s.titulo)}</h2><table>${s.filas
          .map(([k, v]) => `<tr><th>${e(k)}</th><td>${e(v)}</td></tr>`)
          .join('')}</table>`,
    )
    .join('');
  return [
    '<!DOCTYPE html><html><head><meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    '<style>',
    'body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#111827;margin:32px}',
    'h1{color:#0B2A4A;font-size:24px;margin:0 0 4px}',
    'h2{color:#0B2A4A;font-size:16px;margin:24px 0 8px;border-bottom:2px solid #2563EB}',
    'p.sub{color:#4B5563;margin:0 0 16px}',
    'table{width:100%;border-collapse:collapse}',
    'th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #E5E7EB;font-size:13px}',
    'th{font-weight:600;width:60%}',
    'footer{margin-top:32px;color:#6B7280;font-size:11px}',
    '</style></head><body>',
    `<h1>${e(informe.titulo)}</h1><p class="sub">${e(informe.subtitulo)}</p>`,
    secciones,
    `<footer>${e(informe.pie)}</footer>`,
    '</body></html>',
  ].join('');
}
