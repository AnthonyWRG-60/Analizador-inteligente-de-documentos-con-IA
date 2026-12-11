// Interfaz con el Web Worker de IA: cada llamada devuelve una promesa.
import { summaryMessages, parseSummary, NOT_FOUND } from './prompts.js';
import { rankChunks, sentenceWith } from '../analysis/local.js';
import { LIMITS } from '../config.js';

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const pending = new Map();
let nextId = 0;

worker.onmessage = ({ data }) => {
  const job = pending.get(data.id);
  if (!job) return;
  if (data.status === 'progress') job.onProgress?.(data);
  else if (data.status === 'token') job.onToken?.(data.text);
  else {
    pending.delete(data.id);
    data.status === 'done' ? job.resolve(data.result) : job.reject(new Error(data.message));
  }
};

worker.onerror = (e) => {
  for (const job of pending.values()) job.reject(new Error(`No se pudo iniciar la IA: ${e.message || 'error'}`));
  pending.clear();
};

function run(type, payload, handlers = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject, ...handlers });
    worker.postMessage({ id, type, payload });
  });
}

export async function summarize(text, handlers) {
  const truncated = text.length > LIMITS.summaryChars;
  const output = await run('generate', {
    messages: summaryMessages(text.slice(0, LIMITS.summaryChars)),
    maxTokens: 350,
  }, handlers);
  return { ...parseSummary(output), truncated };
}

// Devuelve { respuesta, fuente } — la fuente es la oración del documento donde está la respuesta.
export async function ask(text, question, handlers) {
  const contexts = rankChunks(text, question, LIMITS.qaChunks);
  const best = await run('answer', { question, contexts }, handlers);
  if (best.score < LIMITS.qaMinScore) return { respuesta: NOT_FOUND, fuente: '' };
  return { respuesta: best.answer.trim(), fuente: sentenceWith(best.context, best.answer) };
}

export function findEntities(text, handlers) {
  return run('entities', { text }, handlers);
}
