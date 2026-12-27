const $ = (selector) => document.querySelector(selector);
const MOST_SHOWN = 100;

/** Creates an element. Text is always set as text, so nothing in a spec can run as HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

const errorText = (error) => el('p', { className: 'error', textContent: `Something went wrong: ${error.message}` });

// Switching between the steps
for (const button of document.querySelectorAll('nav button')) {
  button.addEventListener('click', () => {
    for (const other of document.querySelectorAll('nav button')) {
      other.setAttribute('aria-pressed', String(other === button));
      document.getElementById(other.dataset.view).hidden = other !== button;
    }
  });
}

// Using a tool (steps 0 and 2)
function whenAsked(form, server, tool, result) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const args = {};
    for (const input of form.querySelectorAll('input')) {
      if (input.value !== '') args[input.name] = input.type === 'number' ? Number(input.value) : input.value;
    }
    try {
      const outcome = await getJson('/api/try', { method: 'POST', body: JSON.stringify({ server, tool, args }) });
      result.replaceChildren(flow(tool, args, outcome), answer(outcome));
    } catch (error) {
      result.replaceChildren(errorText(error));
    }
  });
}

/** The three boxes: You, Our server, Pet shop. */
function flow(tool, args, { requests, isError }) {
  const reachedShop = requests.length > 0;
  const given = Object.entries(args).map(([name, value]) => `${name} = ${value}`).join(', ');
  const steps = [
    ['done', 'You', `Used the tool ${tool}${given ? ` with ${given}` : ''}`],
    reachedShop
      ? ['done', 'Our server', `Input is fine. Sent: ${requests.join(', ')}`]
      : ['stopped', 'Our server', 'Input is not allowed, so it stopped here'],
    reachedShop
      ? [isError ? 'stopped' : 'done', 'Pet shop', isError ? 'Could not find it' : 'Did it and answered']
      : ['', 'Pet shop', 'Was never asked'],
  ];
  return el(
    'ol',
    { className: 'flow' },
    ...steps.map(([className, who, what]) => el('li', { className }, el('b', { textContent: who }), el('span', { textContent: what }))),
  );
}

function answer({ text, isError }) {
  if (isError) {
    return el('div', {}, el('h3', { textContent: 'Error message sent back' }), el('p', { className: 'error', textContent: text }));
  }
  const cards = [JSON.parse(text)].flat().map((pet) =>
    el(
      'div',
      { className: 'pet' },
      el('b', { textContent: pet.name }),
      el('span', { textContent: [pet.tag, `number ${pet.id}`].filter(Boolean).join(', ') }),
    ),
  );
  return el('div', {}, el('h3', { textContent: 'Answer' }), el('div', { className: 'pets' }, ...cards));
}

for (const form of document.querySelectorAll('#try form')) whenAsked(form, 'hand-written', form.dataset.tool, $('#try .result'));

/** Fills a section with a searchable list for the chosen API (steps 1 and 2). */
function apiList({ spec, search, count, list, items, matches, sentence, row }) {
  let api;

  async function load() {
    const name = spec.value;
    api = undefined;
    count.textContent = 'Reading the file…';
    list.replaceChildren();
    try {
      const loaded = await getJson(`/api/specs/${encodeURIComponent(name)}`);
      if (spec.value !== name) return; // another API was picked meanwhile
      api = loaded;
      show();
    } catch (error) {
      count.textContent = '';
      list.replaceChildren(errorText(error));
    }
  }

  function show() {
    if (!api) return;
    const words = search.value.toLowerCase().split(/\s+/);
    const all = items(api);
    const found = all.filter((item) => words.every((word) => matches(item).toLowerCase().includes(word)));
    let text = sentence(api);
    if (found.length < all.length) text += ` ${found.length.toLocaleString()} match your search.`;
    if (found.length > MOST_SHOWN) text += ` Showing the first ${MOST_SHOWN}.`;
    count.textContent = text;
    list.replaceChildren(...found.slice(0, MOST_SHOWN).map((item) => row(item, spec.value)));
  }

  spec.addEventListener('change', load);
  search.addEventListener('input', show);
  return { spec, load };
}

const describeInput = ({ kind, required, description }) =>
  `(${[kind, required ? 'required' : 'optional'].filter(Boolean).join('; ')}) ${description ?? ''}`;

function inputList(inputs) {
  const rows = inputs.map((input) => el('li', {}, el('b', { textContent: input.name }), el('span', { textContent: ` ${describeInput(input)}` })));
  return el('ul', { className: 'inputs' }, ...(rows.length ? rows : [el('li', { textContent: 'Needs no input.' })]));
}

// Step 1: read an API
const readList = apiList({
  spec: $('#spec'),
  search: $('#search'),
  count: $('#count'),
  list: $('#actions'),
  items: (api) => api.actions,
  matches: (action) => `${action.title} ${action.group} ${action.method} ${action.path}`,
  sentence: (api) => `${api.title} can do ${api.actions.length.toLocaleString()} things.`,
  row: (action) =>
    el(
      'details',
      {},
      el('summary', {}, action.title, el('small', { textContent: action.group })),
      el('code', { textContent: `${action.method} ${action.path}` }),
      inputList(action.inputs),
    ),
});

// Step 2: make the tools
const makeList = apiList({
  spec: $('#make-spec'),
  search: $('#make-search'),
  count: $('#make-count'),
  list: $('#tools'),
  items: (api) => api.tools,
  matches: (tool) => `${tool.name} ${tool.description} ${tool.request}`,
  sentence: (api) => {
    const skipped = api.skipped.length ? ` It could not make ${api.skipped.length} yet (${api.skipped.join('; ')}).` : '';
    return `Our code made ${api.tools.length.toLocaleString()} tools for ${api.title}.${skipped}`;
  },
  row: (tool, specName) =>
    el(
      'details',
      {},
      el('summary', {}, tool.name, el('small', { textContent: tool.description.split('\n')[0] })),
      el('code', { textContent: `Sends ${tool.request}` }),
      // Only the pet shop is pretend. Other tools would call the real API, so they are shown but cannot be used here.
      ...(specName === 'petstore' ? toolForm(tool) : [inputList(tool.inputs)]),
    ),
});

function toolForm(tool) {
  const fields = tool.inputs.map((input) =>
    el(
      'label',
      {},
      `${input.name} ${describeInput(input)}`,
      el('input', { name: input.name, type: /number/.test(input.kind) ? 'number' : 'text', autocomplete: 'off' }),
    ),
  );
  const form = el('form', { noValidate: true }, ...fields, el('button', { textContent: 'Use this tool' }));
  const result = el('div', { className: 'result' });
  result.setAttribute('aria-live', 'polite');
  whenAsked(form, 'generated', tool.name, result);
  return [form, result];
}

try {
  const names = await getJson('/api/specs');
  for (const { spec, load } of [readList, makeList]) {
    spec.replaceChildren(...names.map((name) => el('option', { value: name, textContent: name })));
    spec.value = 'petstore';
    load();
  }
} catch (error) {
  $('#actions').replaceChildren(errorText(error));
  $('#tools').replaceChildren(errorText(error));
}
