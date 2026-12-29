const ask = async (message) => {
  const { result, error } = await chrome.runtime.sendMessage(message);
  if (error) throw new Error(error);
  return result;
};
const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};
const status = document.getElementById('status');
const stop = document.getElementById('stop');
const main = document.getElementById('main');

function say(is, text) {
  status.dataset.is = is;
  status.textContent = text;
}
const button = (text, look, message) => {
  const el = make('button', { type: 'button', className: look, textContent: text });
  el.addEventListener('click', async () => {
    await ask(message);
    await draw();
  });
  return el;
};

function notConnected(problem) {
  if (problem === 'starting') return [make('p', { textContent: 'Looking for the app…' })];
  if (problem === 'closed') return [make('p', { textContent: 'The app did not answer. Restart Brandy Agents, then open this window again.' })];
  return [
    make(
      'section',
      {},
      make('p', { textContent: 'Brandy works from the free Brandy Agents app on this computer.' }),
      make(
        'ol',
        {},
        make('li', { textContent: 'Open Brandy Agents.' }),
        make('li', { textContent: 'Go to Tools, then On this computer.' }),
        make('li', { textContent: 'Press Connect next to Chrome.' })
      )
    ),
  ];
}

function thisTab({ current }) {
  if (!current?.web) return make('p', { textContent: 'Open a website to hand its tab to Brandy.' });
  if (current.mine) {
    return make('section', {}, make('p', { textContent: 'Your agents can use this tab.' }), button('Take this tab back', 'wide', { ask: 'takeBack', tab: current.id }));
  }
  return make(
    'section',
    {},
    make('p', { textContent: 'Your agents only see the tabs they opened. Hand over this one if they should work in it.' }),
    button('Let Brandy use this tab', 'wide main', { ask: 'share', tab: current.id })
  );
}

function theirTabs({ tabs }) {
  if (!tabs.length) return [];
  const rows = tabs.map((tab) => {
    const row = make('button', { type: 'button', textContent: tab.title || tab.url || 'New tab', title: tab.url });
    row.addEventListener('click', () => void ask({ ask: 'show', tab: tab.id }));
    return make('li', {}, row);
  });
  return [make('section', {}, make('h2', { textContent: 'Tabs of your agents' }), make('ul', {}, ...rows))];
}

let before = '';
async function draw() {
  const state = await ask({ ask: 'state' });
  const now = JSON.stringify(state);
  if (now === before) return state.problem;
  before = now;
  stop.hidden = !state.connected;
  stop.textContent = state.paused ? 'Go on' : 'Stop';
  stop.onclick = async () => {
    await ask({ ask: 'pause', on: !state.paused });
    await draw();
  };
  if (!state.connected) {
    say('off', 'Not connected');
    main.replaceChildren(...notConnected(state.problem));
    return state.problem;
  }
  if (state.paused) {
    say('off', 'Stopped by you');
    main.replaceChildren(make('p', { textContent: 'Agents can’t do anything in Chrome until you press Go on.' }), ...theirTabs(state));
    return '';
  }
  if (state.working) say('working', 'Working');
  else say('ready', 'Connected to Brandy Agents');
  main.replaceChildren(thisTab(state), ...theirTabs(state));
  return '';
}

// The line to the app needs a moment right after Chrome starts.
for (let i = 0; i < 8 && (await draw()) === 'starting'; i++) await new Promise((resolve) => setTimeout(resolve, 250));
setInterval(() => void draw(), 2000);
