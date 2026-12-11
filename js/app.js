// Punto de entrada: conecta la interfaz con la extracción de texto y la IA.
import { extractText } from './extractor.js';
import { summarize, ask, findEntities } from './ai/client.js';
import { keywords, concepts, dates, figures } from './analysis/local.js';
import { MODELS } from './config.js';
import * as ui from './ui.js';

const { $ } = ui;
const state = { text: '', busy: false };

const els = {
  input: $('fileInput'),
  dropzone: $('dropzone'),
  fileName: $('fileName'),
  fileInfo: $('fileInfo'),
  btnLoad: $('btnLoad'),
  btnAnalyze: $('btnAnalyze'),
  btnClear: $('btnClear'),
  preview: $('preview'),
  previewStats: $('previewStats'),
  previewSection: $('previewSection'),
  resultsSection: $('resultsSection'),
  summary: $('tab-summary'),
  entities: $('tab-entities'),
  qaList: $('qaList'),
  qaForm: $('qaForm'),
  qaInput: $('qaInput'),
  qaBtn: $('qaBtn'),
};

const DEFAULT_NAME = els.fileName.textContent;
const DEFAULT_INFO = els.fileInfo.textContent;
const SUMMARY_HINT = els.summary.innerHTML;
const ENTITIES_HINT = els.entities.innerHTML;

// Mientras la IA trabaja no se puede cambiar ni borrar el documento.
function setBusy(busy) {
  state.busy = busy;
  const hasDoc = Boolean(state.text);
  els.btnAnalyze.disabled = !hasDoc || busy;
  els.btnClear.disabled = !hasDoc || busy;
  els.btnLoad.disabled = busy;
  els.qaBtn.disabled = busy;
  els.dropzone.classList.toggle('disabled', busy);
}

const formatSize = (bytes) =>
  bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const handlers = { onProgress: ui.modelProgress };

// ---- Carga y extracción ----
async function handleFile(file) {
  if (!file || state.busy) return;
  clear();
  els.fileName.textContent = file.name;
  els.fileInfo.textContent = `${formatSize(file.size)} · extrayendo texto…`;

  try {
    const { text, pages } = await extractText(file);
    state.text = text;

    const words = text.split(/\s+/).length;
    els.fileInfo.textContent = formatSize(file.size);
    els.previewStats.textContent =
      `${pages ? `${pages} pág. · ` : ''}${words.toLocaleString('es')} palabras · ${text.length.toLocaleString('es')} caracteres`;
    els.preview.textContent = text.length > 3000 ? `${text.slice(0, 3000)}…` : text;

    ui.show(els.previewSection);
    ui.show(els.resultsSection);
    ui.setAlert('Documento listo. Presiona "Analizar" o ve a la pestaña Preguntas.', 'success');
  } catch (err) {
    els.fileInfo.textContent = DEFAULT_INFO;
    ui.setAlert(err.message);
  }
  setBusy(false);
}

// ---- Análisis: resumen (IA) + información relevante (local + IA) ----
async function analyze() {
  if (!state.text || state.busy) return;
  const { text } = state;
  setBusy(true);
  ui.setAlert('');
  ui.setActiveTab('summary');

  // Datos inmediatos calculados en el navegador.
  const info = { palabras_clave: keywords(text), conceptos: concepts(text), fechas: dates(text), cifras: figures(text) };
  ui.renderEntities(els.entities, info, true);

  const write = ui.streaming(els.summary, 'Generando resumen con IA…');
  try {
    ui.renderSummary(els.summary, await summarize(text, { ...handlers, onToken: write }));
  } catch (err) {
    ui.renderError(els.summary, `No se pudo generar el resumen: ${err.message}`);
  }

  try {
    Object.assign(info, await findEntities(text, handlers));
    ui.renderEntities(els.entities, info);
  } catch (err) {
    ui.renderEntities(els.entities, info);
    els.entities.prepend(Object.assign(document.createElement('p'), {
      className: 'small text-danger',
      textContent: `No se pudieron detectar nombres: ${err.message}`,
    }));
  }

  ui.hideModelProgress();
  setBusy(false);
}

// ---- Preguntas ----
async function onAsk(event) {
  event.preventDefault();
  const question = els.qaInput.value.trim();
  if (!question || !state.text || state.busy) return;

  els.qaInput.value = '';
  setBusy(true);
  const answer = ui.addQuestion(els.qaList, question);
  try {
    answer.done(await ask(state.text, question, { ...handlers, onToken: answer.write }));
  } catch (err) {
    answer.done(`Error: ${err.message}`, true);
  }
  ui.hideModelProgress();
  setBusy(false);
  els.qaInput.focus();
}

// ---- Limpiar ----
function clear() {
  state.text = '';
  els.input.value = '';
  els.fileName.textContent = DEFAULT_NAME;
  els.fileInfo.textContent = DEFAULT_INFO;
  els.preview.textContent = '';
  els.summary.innerHTML = SUMMARY_HINT;
  els.entities.innerHTML = ENTITIES_HINT;
  els.qaList.replaceChildren();
  ui.show(els.previewSection, false);
  ui.show(els.resultsSection, false);
  ui.setActiveTab('summary');
  ui.setAlert('');
  setBusy(false);
}

// ---- Eventos ----
els.btnLoad.addEventListener('click', () => els.input.click());
els.input.addEventListener('change', () => handleFile(els.input.files[0]));
els.btnAnalyze.addEventListener('click', analyze);
els.btnClear.addEventListener('click', clear);
els.qaForm.addEventListener('submit', onAsk);

document.querySelectorAll('[data-tab]').forEach((btn) =>
  btn.addEventListener('click', () => ui.setActiveTab(btn.dataset.tab)));

['dragenter', 'dragover'].forEach((type) => els.dropzone.addEventListener(type, (e) => {
  e.preventDefault();
  els.dropzone.classList.add('dragover');
}));
['dragleave', 'drop'].forEach((type) => els.dropzone.addEventListener(type, (e) => {
  e.preventDefault();
  els.dropzone.classList.remove('dragover');
}));
els.dropzone.addEventListener('drop', (e) => handleFile(e.dataTransfer.files[0]));

$('modelName').textContent = Object.values(MODELS).join(' · ');
