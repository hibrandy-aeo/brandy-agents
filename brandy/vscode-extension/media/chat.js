/* global acquireVsCodeApi */
import { markdown } from './markdown.js';

const app = acquireVsCodeApi();
const tell = (kind, more = {}) => app.postMessage({ kind, ...more });

function make(tag, about = {}, ...children) {
  const node = Object.assign(document.createElement(tag), about);
  node.append(...children);
  return node;
}
const button = (text, onclick, look = 'btn') => make('button', { type: 'button', className: look, onclick }, text);

const log = make('div', { id: 'log', role: 'log' });
const now = make('div', { id: 'now' });
const asks = make('div', { id: 'asks' });
asks.setAttribute('aria-live', 'polite');
const parts = make('div', { id: 'parts' });
const input = make('textarea', { rows: 1, placeholder: 'What should Brandy do?', value: app.getState()?.draft ?? '' });
input.setAttribute('aria-label', 'Message');
const place = button('Brandy', () => tell('pick', { what: 'agent' }), 'pick');
place.title = 'Pick the agent for a new chat';
const model = button('', () => tell('pick', { what: 'model' }), 'pick');
model.title = 'Change the AI model of this chat';
const go = button('', () => (stops ? tell('stop') : send()), 'go');
document.body.append(log, now, asks, make('div', { id: 'box' }, parts, input, make('div', { className: 'bar' }, place, model, go)));

const ICONS = { send: 'M8 13V3M3.5 7.5 8 3l4.5 4.5', stop: 'M4.5 4.5h7v7h-7z' };
let items = [];
let nodes = [];
let notes = [];
let view = { state: 'idle', asks: [], checklist: null, doing: '' };
let busy = '';
let stops = false;
let added = 0;

function draw(item) {
  if (item.kind === 'text') return make('div', { className: 'text' }, ...markdown(item.text));
  if (item.kind === 'user') return make('div', { className: 'user' }, item.text);
  if (item.kind === 'step') {
    const text = item.state === 'done' ? item.did : item.state === 'failed' ? `Did not work: ${item.ask}` : item.ask;
    return make('div', { className: `step ${item.state}` }, text);
  }
  if (item.kind === 'file') {
    return make('button', { type: 'button', className: 'file', onclick: () => tell('file', { path: item.path }) }, item.title, make('small', {}, item.path));
  }
  return make('div', { className: 'note' }, item.text);
}

const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 60;

function drawAsk(ask) {
  if (ask.kind === 'ok') {
    const say = (answer) => () => {
      answered.add(ask.id);
      drawRest();
      tell('answer', { ask: ask.id, answer });
    };
    return make(
      'section',
      { className: 'ask' },
      make('b', {}, ask.title),
      make('dl', {}, ...ask.lines.flatMap(({ label, text }) => [make('dt', {}, label), make('dd', {}, text)])),
      make('div', { className: 'row' }, button('Allow', say('yes'), 'btn main'), ...(ask.always ? [button('Always allow', say('always'))] : []), button('Don’t allow', say('no')))
    );
  }
  const fields = ask.fields.map((field) => {
    if (field.type === 'yes-no') return [field, make('input', { type: 'checkbox' })];
    if (field.type !== 'choice') return [field, make('input', { type: field.type, required: field.needed })];
    const options = field.options.map(({ value, title }) => make('option', { value }, title));
    return [field, make('select', { required: field.needed }, make('option', { value: '' }, 'Pick one'), ...options)];
  });
  const reply = (value) => {
    answered.add(ask.id);
    drawRest();
    tell('reply', { ask: ask.id, reply: value });
  };
  const form = make(
    'form',
    { className: 'ask' },
    make('b', {}, ask.title),
    ...fields.map(([field, box]) => (field.type === 'yes-no' ? make('label', {}, box, field.title) : make('label', {}, field.title, box))),
    make('div', { className: 'row' }, make('button', { type: 'submit', className: 'btn main' }, 'Answer'), button('Don’t answer', () => reply(null)))
  );
  form.onsubmit = (event) => {
    event.preventDefault();
    const value = ([field, box]) => (field.type === 'yes-no' ? box.checked : field.type === 'number' ? Number(box.value) : box.value);
    reply(Object.fromEntries(fields.filter(([field, box]) => field.type === 'yes-no' || box.value !== '').map((one) => [one[0].name, value(one)])));
  };
  return form;
}
const answered = new Set();
let shownAsks = '';

function drawRest() {
  const working = view.state === 'working' || !!busy;
  const steps = view.state !== 'idle' ? view.checklist : null;
  const line = working && make('p', { className: 'doing-line' }, `${busy || view.doing || 'Thinking'}…`);
  const list =
    steps &&
    make('ul', {}, ...steps.steps.map((step, at) => make('li', { className: at < steps.done ? 'done' : at === steps.done ? 'here' : 'next' }, step)));
  now.replaceChildren(...[list, line].filter(Boolean));

  // What someone is typing in a question must not go away with the next news.
  const open = view.asks.filter(({ id }) => !answered.has(id));
  const key = open.map(({ id }) => id).join();
  if (key !== shownAsks) {
    shownAsks = key;
    asks.replaceChildren(...open.map(drawAsk));
  }

  stops = view.state !== 'idle' && !input.value.trim();
  go.title = go.ariaLabel = stops ? 'Stop' : 'Send';
  go.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${stops ? ICONS.stop : ICONS.send}"/></svg>`;
  go.disabled = !stops && !input.value.trim() && added === 0;
  empty.hidden = nodes.length + notes.length > 0;
}

const empty = make('div', { className: 'empty' }, make('h2', {}, 'Brandy Agents'), make('p', {}, 'Say what you need. The agents work in the folder you have open.'));
log.append(empty);

function grow() {
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight}px`;
}
function send() {
  if (!input.value.trim() && added === 0) return;
  tell('send', { text: input.value.trim() });
}

input.addEventListener('input', () => {
  app.setState({ draft: input.value });
  grow();
  drawRest();
});
input.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && view.state !== 'idle') tell('stop');
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  send();
});

window.addEventListener('message', ({ data }) => {
  const follow = atEnd();
  if (data.kind === 'chat') {
    // A step that is over changes, and nothing before the first change has to be drawn again.
    nodes.splice(data.from).forEach((node) => node.remove());
    items = [...items.slice(0, data.from), ...data.items];
    const more = data.items.map(draw);
    nodes.push(...more);
    notes.forEach((node) => node.remove());
    notes = [];
    log.append(...more);
    view = data.view;
    input.placeholder = data.open ? 'Write to the agent' : 'What should Brandy do?';
  } else if (data.kind === 'note') {
    const node = draw({ kind: 'note', text: data.text });
    notes.push(node);
    log.append(node);
  } else if (data.kind === 'busy') busy = data.text;
  else if (data.kind === 'sent') {
    input.value = '';
    app.setState({ draft: '' });
    grow();
  } else if (data.kind === 'place') {
    place.textContent = data.place;
    model.textContent = data.model;
  } else if (data.kind === 'parts') {
    added = data.parts.length;
    parts.replaceChildren(
      ...data.parts.map((label, at) => {
        const part = button(`${label} ×`, () => tell('dropPart', { at }), 'part');
        part.title = 'Leave it out';
        return part;
      })
    );
    if (added > 0) input.focus();
  }
  drawRest();
  if (follow || data.kind === 'note') log.scrollTop = log.scrollHeight;
});

grow();
drawRest();
tell('ready');
