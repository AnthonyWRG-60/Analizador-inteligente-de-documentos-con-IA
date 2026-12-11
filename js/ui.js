// Funciones de renderizado. Todo el contenido usa textContent para evitar inyección de HTML.
export const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function show(node, visible = true) {
  node.classList.toggle('d-none', !visible);
}

export function setAlert(message, type = 'danger') {
  const box = $('alert');
  box.className = `alert alert-${type} mt-3 mb-0`;
  box.textContent = message;
  show(box, Boolean(message));
}

// Barra de descarga de los modelos.
export function modelProgress({ label, loaded, total }) {
  const pct = Math.min(100, Math.round((loaded / total) * 100));
  const mb = (b) => (b / 1024 / 1024).toFixed(0);
  show($('modelStatus'), pct < 100);
  $('modelLabel').textContent = `Descargando ${label} (solo la primera vez)…`;
  $('modelPercent').textContent = `${mb(loaded)} / ${mb(total)} MB`;
  $('modelBar').style.width = `${pct}%`;
}

export function hideModelProgress() {
  show($('modelStatus'), false);
}

const spinner = (message) => {
  const row = el('div', 'd-flex align-items-center gap-2 text-secondary');
  row.append(el('div', 'spinner-border spinner-border-sm'), el('span', null, message));
  return row;
};

export function loading(container, message) {
  container.replaceChildren(spinner(message));
}

// Muestra el texto mientras el modelo lo va generando.
export function streaming(container, message) {
  const out = el('p', 'answer text-secondary mb-0');
  container.replaceChildren(spinner(message), out);
  return (text) => { out.textContent = (out.textContent + text).trimStart(); };
}

export function renderError(container, message) {
  container.replaceChildren(el('div', 'alert alert-danger mb-0', message));
}

export function renderSummary(container, { resumen, ideas, truncated }) {
  container.replaceChildren();
  if (truncated) {
    container.append(el('p', 'small text-warning-emphasis mb-3',
      'El documento es extenso: el resumen se generó con su parte inicial.'));
  }
  container.append(el('h3', null, 'Resumen'), el('p', 'mb-4', resumen || 'Sin resumen.'));
  if (ideas.length) {
    const ul = el('ul', 'mb-0');
    ideas.forEach((idea) => ul.append(el('li', 'mb-1', idea)));
    container.append(el('h3', null, 'Ideas principales'), ul);
  }
}

const ENTITY_LABELS = {
  palabras_clave: 'Palabras clave',
  conceptos: 'Conceptos importantes',
  personas: 'Nombres / personas',
  organizaciones: 'Organizaciones',
  lugares: 'Lugares',
  fechas: 'Fechas',
  cifras: 'Datos y cifras',
};

// Dibuja los grupos con datos; si `pending` es true, avisa que faltan los nombres (IA).
export function renderEntities(container, data, pending = false) {
  container.replaceChildren();
  const groups = Object.entries(ENTITY_LABELS).filter(([key]) => data[key]?.length);

  for (const [key, label] of groups) {
    const wrap = el('div', 'd-flex flex-wrap gap-2 mb-4');
    data[key].forEach((item) => wrap.append(el('span', 'badge badge-soft rounded-pill fs-6', item)));
    container.append(el('h3', null, label), wrap);
  }
  if (pending) container.append(spinner('Detectando nombres, organizaciones y lugares con IA…'));
  else if (!groups.length) container.append(el('p', 'text-secondary mb-0', 'No se identificó información relevante.'));
}

// Añade un par pregunta/respuesta; devuelve funciones para completar la respuesta.
export function addQuestion(list, question) {
  const item = el('div', 'qa-item');
  const answer = el('div', 'answer text-secondary', 'Buscando en el documento…');
  item.append(el('div', 'fw-medium mb-1', question), answer);
  list.append(item);
  item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  return {
    done({ respuesta, fuente }) {
      answer.textContent = respuesta;
      answer.className = 'answer';
      if (fuente) item.append(el('div', 'small text-secondary fst-italic mt-1', `Fuente: “${fuente}”`));
    },
    error(message) {
      answer.textContent = message;
      answer.className = 'answer text-danger';
    },
  };
}

export function setActiveTab(name) {
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === name);
  });
  document.querySelectorAll('.tab-pane-x').forEach((pane) => {
    show(pane, pane.id === `tab-${name}`);
  });
}
