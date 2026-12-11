// Web Worker: ejecuta los modelos de IA (Transformers.js desde jsDelivr) sin bloquear la interfaz.
import { CDN, MODELS } from '../config.js';

const { pipeline, TextStreamer } = await import(CDN.transformers);

const loaded = {};
let queue = Promise.resolve();

const post = (msg) => self.postMessage(msg);

// Agrupa el progreso de descarga de todos los archivos de un modelo.
function progress(id, label) {
  const files = new Map();
  return (p) => {
    if (p.status !== 'progress' || !p.total) return;
    files.set(p.file, p);
    let done = 0;
    let total = 0;
    for (const f of files.values()) { done += f.loaded; total += f.total; }
    post({ id, status: 'progress', label, loaded: done, total });
  };
}

function load(key, task, options, id, label) {
  loaded[key] ??= pipeline(task, MODELS[key], { ...options, progress_callback: progress(id, label) })
    .catch((err) => { delete loaded[key]; throw err; });
  return loaded[key];
}

// WebGPU (tarjeta gráfica) es mucho más rápido; si no existe se usa WASM (CPU).
// Se usa q4 y no q4f16 porque la media precisión produce texto basura en algunas GPU Intel.
async function llmOptions() {
  try {
    if (await navigator.gpu?.requestAdapter()) return { device: 'webgpu', dtype: 'q4' };
  } catch { /* sin WebGPU */ }
  return { device: 'wasm', dtype: 'q8' };
}

// ---- Tareas ----
async function generate(id, { messages, maxTokens }) {
  const llm = await load('llm', 'text-generation', await llmOptions(), id, 'modelo de lenguaje');
  const streamer = new TextStreamer(llm.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (text) => post({ id, status: 'token', text: text.replace(/<\/?think>/g, '') }),
  });
  const out = await llm(messages, {
    max_new_tokens: maxTokens,
    do_sample: false,
    repetition_penalty: 1.1,
    streamer,
  });
  return out[0].generated_text.at(-1).content.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

// Une los sub-tokens (B-/I-, ##) en entidades completas.
function group(tokens) {
  const entities = [];
  let cur = null;
  for (const t of tokens) {
    const type = t.entity.slice(2);
    const piece = t.word.startsWith('##');
    const word = piece ? t.word.slice(2) : t.word;
    const follows = cur && t.index === cur.last + 1 && (piece || (t.entity.startsWith('I-') && type === cur.type));

    if (follows) {
      cur.text += piece || /^[.,'’)-]$/.test(word) || cur.text.endsWith('-') ? word : ` ${word}`;
      cur.last = t.index;
      cur.scores.push(t.score);
    } else if (!piece) {
      cur = { type, text: word, last: t.index, scores: [t.score] };
      entities.push(cur);
    }
  }
  return entities;
}

async function entities(id, { text }) {
  const ner = await load('ner', 'token-classification', { dtype: 'q8' }, id, 'modelo de entidades');
  const result = { PER: new Map(), ORG: new Map(), LOC: new Map() };

  // El modelo admite ~512 tokens: se procesa por fragmentos de oraciones.
  const sentences = text.slice(0, 20000).split(/(?<=[.!?\n])\s+/);
  let block = '';
  const blocks = [];
  for (const s of sentences) {
    if (block.length + s.length > 800) { blocks.push(block); block = ''; }
    block += `${s} `;
  }
  if (block.trim()) blocks.push(block);

  for (const b of blocks) {
    for (const e of group(await ner(b))) {
      const avg = e.scores.reduce((a, x) => a + x, 0) / e.scores.length;
      const name = e.text.trim();
      if (!result[e.type] || avg < 0.75 || name.length < 3 || /^\p{Lu}\p{Ll}{0,3}\.$/u.test(name)) continue;
      result[e.type].set(name.toLowerCase(), name);
    }
  }
  const list = (m) => [...m.values()].slice(0, 15);
  return { personas: list(result.PER), organizaciones: list(result.ORG), lugares: list(result.LOC) };
}

// Preguntas: modelo extractivo en CPU (WASM). Busca la respuesta en cada fragmento y se queda
// con la de mayor confianza. Es rápido y no ocupa la tarjeta gráfica.
async function answer(id, { question, contexts }) {
  const qa = await load('qa', 'question-answering', { dtype: 'q8', device: 'wasm' }, id, 'modelo de preguntas');
  let best = { answer: '', score: 0, context: '' };
  for (const context of contexts) {
    const out = await qa(question, context);
    const result = Array.isArray(out) ? out[0] : out;
    if (result?.answer?.trim() && result.score > best.score) best = { ...result, context };
  }
  return best;
}

const TASKS = { generate, entities, answer };

// Las tareas se ejecutan en cola, una a la vez.
self.onmessage = ({ data: { id, type, payload } }) => {
  queue = queue.then(async () => {
    try {
      post({ id, status: 'done', result: await TASKS[type](id, payload) });
    } catch (err) {
      post({ id, status: 'error', message: err?.message || String(err) });
    }
  });
};
