// Instrucciones (prompts) para el modelo de lenguaje y lectura de sus respuestas.

const SYSTEM = 'Eres un asistente que analiza documentos. Respondes siempre en español, ' +
  'de forma clara y usando únicamente la información del documento.';

export const NOT_FOUND = 'No encontré esa información en el documento.';

// Qwen3 desactiva su modo de "razonamiento" con /no_think: responde más rápido.
const NO_THINK = ' /no_think';

export function summaryMessages(text) {
  return [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: `Documento:\n"""\n${text}\n"""\n\n` +
        'Analiza el documento y responde con este formato exacto:\n' +
        'RESUMEN: un párrafo de 3 a 5 oraciones con lo más importante.\n' +
        'IDEAS PRINCIPALES:\n- primera idea\n- segunda idea\n- tercera idea' + NO_THINK,
    },
  ];
}

export function questionMessages(context, question) {
  return [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: `Fragmentos del documento:\n"""\n${context}\n"""\n\n` +
        `Pregunta: ${question}\n\n` +
        'Responde en 1 a 3 oraciones usando solo los fragmentos. ' +
        `Si la respuesta no aparece en ellos, responde exactamente: "${NOT_FOUND}"` + NO_THINK,
    },
  ];
}

// Separa la salida del modelo en { resumen, ideas[] } aunque no siga el formato al pie de la letra.
export function parseSummary(output) {
  const clean = output.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim();
  const [before, after = ''] = clean.split(/ideas\s+principales\s*:?/i);
  const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/;

  const ideas = after.split('\n').filter((l) => bullet.test(l)).map((l) => l.replace(bullet, '').trim());
  const bodyLines = before.split('\n').filter((l) => {
    if (bullet.test(l) && !after) {
      ideas.push(l.replace(bullet, '').trim());
      return false;
    }
    return true;
  });
  const resumen = bodyLines.join(' ').replace(/^\s*resumen\s*:?\s*/i, '').replace(/\s+/g, ' ').trim();

  return { resumen, ideas: ideas.filter(Boolean) };
}
