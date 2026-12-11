// Configuración general. Todo se carga desde jsDelivr y Hugging Face: no hay servidor ni claves.
export const CDN = {
  transformers: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2',
  pdfjs: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build',
};

export const MODELS = {
  llm: 'onnx-community/Qwen3-0.6B-ONNX',                          // resumen e ideas principales
  qa: 'onnx-community/xlm-roberta-base-squad2-distilled-ONNX',    // preguntas y respuestas
  ner: 'Xenova/bert-base-multilingual-cased-ner-hrl',             // personas, organizaciones y lugares
};

export const LIMITS = {
  fileSize: 15 * 1024 * 1024,   // 15 MB
  minChars: 50,                 // texto mínimo procesable
  summaryChars: 6000,           // texto máximo enviado al modelo para resumir
  qaChunks: 4,                  // fragmentos del documento revisados por pregunta
  qaMinScore: 0.1,              // confianza mínima para aceptar una respuesta
};
