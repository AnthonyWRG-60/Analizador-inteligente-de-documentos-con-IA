// Extracción de texto de archivos PDF (PDF.js vía jsDelivr) y TXT.
import { CDN, LIMITS } from './config.js';

const PDFJS = CDN.pdfjs;
const MAX_SIZE = LIMITS.fileSize;
const MIN_CHARS = LIMITS.minChars;

let pdfjsLib;

async function loadPdfJs() {
  if (!pdfjsLib) {
    pdfjsLib = await import(`${PDFJS}/pdf.min.mjs`);
    pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
  }
  return pdfjsLib;
}

async function readPdf(file) {
  const { getDocument } = await loadPdfJs();
  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const { items } = await page.getTextContent();
    pages.push(items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join(''));
  }
  return { text: pages.join('\n\n'), pages: pdf.numPages };
}

export function getType(file) {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (file.type === 'text/plain' || name.endsWith('.txt')) return 'txt';
  return null;
}

// Devuelve { text, pages } o lanza un Error con un mensaje para el usuario.
export async function extractText(file) {
  const type = getType(file);
  if (!type) throw new Error('Formato no admitido. Selecciona un archivo PDF o TXT.');
  if (file.size === 0) throw new Error('El archivo está vacío.');
  if (file.size > MAX_SIZE) throw new Error('El archivo supera el tamaño máximo de 15 MB.');

  const result = type === 'pdf' ? await readPdf(file) : { text: await file.text(), pages: null };
  result.text = result.text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

  if (result.text.length < MIN_CHARS) {
    throw new Error(type === 'pdf'
      ? 'El PDF no contiene texto procesable (puede ser un documento escaneado o una imagen).'
      : 'El archivo no contiene suficiente texto para analizar.');
  }
  return result;
}
