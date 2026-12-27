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

// Step 0: use a tool
for (const form of document.querySelectorAll('form')) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { tool } = form.dataset;
    const args = {};
    for (const input of form.querySelectorAll('input')) {
      if (input.value !== '') args[input.name] = input.type === 'number' ? Number(input.value) : input.value;
    }
    try {
      const result = await getJson('/api/try', { method: 'POST', body: JSON.stringify({ tool, args }) });
      showFlow(tool, args, result);
      showAnswer(result);
    } catch (error) {
      $('#answer').replaceChildren(errorText(error));
    }
  });
}

function showFlow(tool, args, { requests, isError }) {
  const reachedShop = requests.length > 0;
  const given = Object.entries(args).map(([name, value]) => `${name} = ${value}`).join(', ');
  const steps = [
    ['done', 'You', `Used the tool ${tool}${given ? ` with ${given}` : ''}`],
    reachedShop
      ? ['done', 'Our server', `Input is fine. Sent: ${requests.join(', ')}`]
      : ['stopped', 'Our server', 'Input is not allowed, so it stopped here'],
    reachedShop
      ? [isError ? 'stopped' : 'done', 'Pet shop', isError ? 'Could not find it' : 'Found it and answered']
      : ['', 'Pet shop', 'Was never asked'],
  ];
  $('#flow').replaceChildren(
    ...steps.map(([className, who, what]) => el('li', { className }, el('b', { textContent: who }), el('span', { textContent: what }))),
  );
}

function showAnswer({ text, isError }) {
  if (isError) {
    $('#answer').replaceChildren(el('h3', { textContent: 'Error message sent back' }), el('p', { className: 'error', textContent: text }));
    return;
  }
  const pets = [JSON.parse(text)].flat();
  const cards = pets.map((pet) =>
    el('div', { className: 'pet' }, el('b', { textContent: pet.name }), el('span', { textContent: `${pet.tag}, number ${pet.id}` })),
  );
  $('#answer').replaceChildren(el('h3', { textContent: 'Answer' }), el('div', { className: 'pets' }, ...cards));
}

// Step 1: read an API
let api = { title: '', actions: [] };

async function loadApi() {
  const name = $('#spec').value;
  $('#count').textContent = 'Reading the file…';
  $('#actions').replaceChildren();
  try {
    const loaded = await getJson(`/api/specs/${encodeURIComponent(name)}`);
    if ($('#spec').value !== name) return; // another API was picked meanwhile
    api = loaded;
    showActions();
  } catch (error) {
    $('#count').textContent = '';
    $('#actions').replaceChildren(errorText(error));
  }
}

function showActions() {
  const words = $('#search').value.toLowerCase().split(/\s+/);
  const found = api.actions.filter((action) => {
    const text = `${action.title} ${action.group} ${action.method} ${action.path}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const total = api.actions.length.toLocaleString();
  let count = `${api.title} can do ${total} things.`;
  if (found.length < api.actions.length) count += ` ${found.length.toLocaleString()} match your search.`;
  if (found.length > MOST_SHOWN) count += ` Showing the first ${MOST_SHOWN}.`;
  $('#count').textContent = count;
  $('#actions').replaceChildren(...found.slice(0, MOST_SHOWN).map(actionRow));
}

function actionRow(action) {
  const inputs = action.inputs.map((input) =>
    el(
      'li',
      {},
      el('b', { textContent: input.name }),
      el('span', {
        textContent: ` (${[input.kind, input.required ? 'required' : 'optional'].filter(Boolean).join('; ')}) ${input.description ?? ''}`,
      }),
    ),
  );
  return el(
    'details',
    {},
    el('summary', {}, action.title, el('small', { textContent: action.group })),
    el('code', { textContent: `${action.method} ${action.path}` }),
    el('ul', { className: 'inputs' }, ...(inputs.length ? inputs : [el('li', { textContent: 'Needs no input.' })])),
  );
}

$('#spec').addEventListener('change', loadApi);
$('#search').addEventListener('input', showActions);

try {
  const names = await getJson('/api/specs');
  $('#spec').replaceChildren(...names.map((name) => el('option', { value: name, textContent: name })));
  $('#spec').value = 'petstore';
  await loadApi();
} catch (error) {
  $('#actions').replaceChildren(errorText(error));
}
