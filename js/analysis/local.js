// Análisis local (sin IA): palabras clave, conceptos, fechas, cifras y
// selección de los fragmentos más relevantes para una pregunta.

const STOPWORDS = new Set(`
a al algo algunas algunos ante antes aquel aquella aquellas aquellos aqui asi aun aunque bajo bien cada casi
como con contra cual cuales cualquier cuando cuanto de del desde donde dos durante e el ella ellas ellos en
entre era eran es esa esas ese eso esos esta estaba estado estan estar estas este esto estos fue fueron gran
ha haber habia han hasta hay la las le les lo los mas me mediante mi mientras mismo mucho muy nada ni no nos
nuestra nuestro o os otra otras otro otros para pero poco por porque pues que quien se sea segun ser si sido
siempre sin sino sobre solo son su sus tal tambien tan tanto te tiene tienen todo todos toda todas tras tu
un una uno unos unas usted y ya cual cuya cuyo dicha dicho debe deben puede pueden parte forma vez veces cada
sera seran deberan debera podra podran tienen hace hacer otro presente mismo misma caso casos manera
the and of to in for on with is are was were be by this that from as at or an it its not
`.split(/\s+/).filter(Boolean));

const MONTHS = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre';

export const normalize = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const words = (text) => text.match(/\p{L}[\p{L}\p{N}-]*/gu) || [];
const isContent = (w) => w.length >= 4 && !STOPWORDS.has(normalize(w));
const unique = (list) => [...new Map(list.map((x) => [normalize(x), x])).values()];

// Cuenta elementos y devuelve los más frecuentes (conserva la forma original más común).
function topCounts(items, n, min = 1) {
  const counts = new Map();
  for (const item of items) {
    const key = normalize(item);
    const entry = counts.get(key) || { count: 0, form: item };
    entry.count++;
    counts.set(key, entry);
  }
  return [...counts.values()]
    .filter((e) => e.count >= min)
    .sort((a, b) => b.count - a.count)
    .slice(0, n)
    .map((e) => e.form);
}

export function keywords(text, n = 12) {
  const list = words(text).filter(isContent).map((w) => w.toLowerCase());
  const frequent = topCounts(list, n, 2);
  return frequent.length >= 5 ? frequent : topCounts(list, n);
}

// Frases de 2–3 palabras de contenido (permite "de"/"del" en medio) que se repiten.
export function concepts(text, n = 8) {
  const phrases = [];
  for (const sentence of text.split(/[.;:!?\n]+/)) {
    const w = words(sentence).map((x) => x.toLowerCase());
    for (let i = 0; i < w.length - 1; i++) {
      if (!isContent(w[i])) continue;
      if (isContent(w[i + 1])) phrases.push(`${w[i]} ${w[i + 1]}`);
      if (/^(de|del)$/.test(w[i + 1]) && w[i + 2] && isContent(w[i + 2])) {
        phrases.push(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
      }
    }
  }
  return topCounts(phrases, n, 2);
}

export function dates(text) {
  const patterns = [
    new RegExp(`\\b\\d{1,2}\\s+de\\s+(?:${MONTHS})(?:\\s+(?:de|del)\\s+\\d{4})?`, 'gi'),
    new RegExp(`\\b(?:${MONTHS})\\s+(?:de|del)\\s+\\d{4}`, 'gi'),
    /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
    /\b(?:19|20)\d{2}\b/g,
  ];
  const found = [];
  for (const re of patterns) {
    for (const [match] of text.matchAll(re)) {
      if (!found.some((f) => f.includes(match))) found.push(match);
    }
  }
  return unique(found).slice(0, 15);
}

export function figures(text) {
  const num = String.raw`(?<![\d:.,])\d+(?:[.,]\d+)*`;   // no toma horas (7:00) ni numeración (1.)
  const patterns = [
    new RegExp(`${num}\\s?%`, 'g'),
    /(?:S\/\.?|US\$|\$|€)\s?\d+(?:[.,]\d+)*/g,
    new RegExp(`${num}\\s+(?:millones|mil|soles|dólares|euros)\\b`, 'gi'),
    new RegExp(`${num}\\s+\\p{L}{3,}`, 'gu'),
  ];
  const found = [];
  for (const re of patterns) {
    for (const [match] of text.matchAll(re)) {
      const last = match.split(/\s+/).pop();
      if (/^(?:19|20)\d{2}\b/.test(match) && !/%/.test(match)) continue;  // años → fechas
      if (last.length > 1 && last === last.toUpperCase()) continue;        // títulos: "1 OBJETIVO"
      if (STOPWORDS.has(normalize(last)) || new RegExp(`^(?:${MONTHS})$`, 'i').test(last)) continue;
      if (!found.some((f) => f.includes(match.trim()))) found.push(match.trim());
    }
  }
  return unique(found).slice(0, 15);
}

// Divide el texto en fragmentos de ~maxLen caracteres respetando párrafos y oraciones.
export function chunk(text, maxLen = 700) {
  const pieces = text.split(/\n\s*\n|(?<=[.!?])\s+/);
  const chunks = [];
  let current = '';
  for (const piece of pieces) {
    if (current && current.length + piece.length > maxLen) {
      chunks.push(current.trim());
      current = '';
    }
    current += `${piece} `;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

// Devuelve los `n` fragmentos que comparten más términos con la pregunta (búsqueda simple).
export function rankChunks(text, question, n = 4) {
  const stem = (w) => normalize(w).slice(0, 5);   // "reincide" ≈ "reincidencia"
  const terms = new Set(words(question).filter(isContent).map(stem));
  return chunk(text)
    .map((content, index) => {
      const stems = new Set(words(content).map(stem));
      return { content, index, score: [...terms].filter((t) => stems.has(t)).length };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, n)
    .map((c) => c.content);
}

// Oración del fragmento que contiene la respuesta (para mostrar la fuente).
export function sentenceWith(context, answer) {
  const i = context.indexOf(answer);
  if (i < 0) return answer;
  const before = context.slice(0, i);
  const start = Math.max(before.lastIndexOf('. '), before.lastIndexOf('? '), before.lastIndexOf('! ')) + 2;
  const end = context.slice(i + answer.length).search(/[.!?](\s|$)/);
  const stop = end < 0 ? context.length : i + answer.length + end + 1;
  return context.slice(start > 1 ? start : 0, stop).replace(/^[-•\s]+/, '').trim();
}
