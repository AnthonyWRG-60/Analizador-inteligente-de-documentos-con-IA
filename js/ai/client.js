// Interfaz con el Web Worker de IA: cada llamada devuelve una promesa.
import { summaryMessages, questionMessages, parseSummary } from './prompts.js';
import { selectContext } from '../analysis/local.js';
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

export function ask(text, question, handlers) {
  return run('generate', {
    messages: questionMessages(selectContext(text, question, LIMITS.contextChars), question),
    maxTokens: 200,
  }, handlers);
}

export function findEntities(text, handlers) {
  return run('entities', { text }, handlers);
}
