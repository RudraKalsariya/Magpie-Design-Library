// /start: setting Magpie up in this browser.
//
//   1 Welcome  ->  2 Browser check  ->  3 Choose your folder  ->  4 You're all set  ->  /
//
// /start?mode=open is the short way back in ("Log in"): check the browser, pick
// the Magpie folder, straight into the app. ?mode=switch is the same, from
// Settings > Switch library.
//
// Folder access belongs to this site's address, so the folder has to be picked
// here, not on the landing page.

import { el, page, intro, steps, actions, button, linkButton, textButton, textLink, copyable, checkIcon, alertIcon, DOWNLOAD, SITE } from './ui.js';
import { detectBrowser, BRAVE_FLAG } from './browser.js';
import { pickFolder, inspect, magpieFolderIn, rememberFolder, savedFolder } from './folder.js';

const APP = location.origin;
const STEPS = 4;

let gate;
let browser;
let mode; // 'setup' | 'open' | 'switch'

export async function startOnboarding(gateEl) {
  gate = gateEl;
  browser = await detectBrowser();
  mode = new URLSearchParams(location.search).get('mode');
  if (!['open', 'switch'].includes(mode)) mode = 'setup';
  if (mode === 'setup') return welcome();
  if (!browser.supported) return browserCheck();
  return openLibrary();
}

const loginLink = () => textLink('Already use Magpie? Log in', '/start?mode=open');
const setupLink = () => textLink('New to Magpie? Get started', '/start');
const stepCounter = (n) => el('span', { class: 'g-counter' }, `Step ${n} of ${STEPS}`);

/** Runs a button's action; a cancelled picker does nothing, anything else is shown. */
async function run(fn) {
  try {
    await fn();
  } catch (err) {
    if (err?.name === 'AbortError') return;
    console.error(err);
    problem(err);
  }
}

// ---------- 1. welcome ----------

function welcome() {
  const item = (n, title, text) => el('li', {}, el('span', { class: 'g-num' }, n), el('div', {}, el('b', {}, title), el('p', {}, text)));
  page(gate, {
    headerRight: stepCounter(1),
    progress: { step: 1, of: STEPS },
    body: [
      ...intro({
        eyebrow: 'Get started',
        title: ['Let’s set up', 'your library.'],
        lede: el('p', {}, 'Magpie keeps your design references in a folder on your own computer. Setting it up takes about a minute, and there’s no account to make.'),
      }),
      el(
        'ol',
        { class: 'g-plan' },
        item('01', 'Check your browser', 'Magpie needs a browser that can save into a folder you choose.'),
        item('02', 'Choose a folder', 'This is your library. Everything you add is saved there as ordinary files.'),
        item('03', 'Start collecting', 'Drop in images, fonts, PDFs and links. Magpie keeps them tidy.'),
      ),
      actions(button('Let’s go', () => browserCheck(), true)),
      el('p', { class: 'g-fine' }, loginLink()),
    ],
  });
}

// ---------- 2. browser check ----------

function browserCheck() {
  const back = mode === 'setup' ? el('p', { class: 'g-fine' }, textButton('Back', welcome)) : el('p', { class: 'g-fine' }, setupLink());
  const progress = mode === 'setup' ? { step: 2, of: STEPS } : null;
  const headerRight = mode === 'setup' ? stepCounter(2) : null;
  const next = () => (mode === 'setup' ? chooseFolder() : openLibrary());

  if (browser.kind === 'ready') {
    return page(gate, {
      headerRight,
      progress,
      body: [
        ...intro({ eyebrow: 'Browser check', title: [`${browser.name === 'your browser' ? 'Your browser' : browser.name} is`, 'good to go.'] }),
        el(
          'div',
          { class: 'g-status ok' },
          checkIcon(),
          el('p', {}, 'It can save files straight into a folder you choose. That’s what keeps your library on your computer instead of on a server.'),
        ),
        actions(button('Continue', next, true)),
        back,
      ],
    });
  }

  if (browser.kind === 'brave') {
    return page(gate, {
      headerRight,
      progress,
      body: [
        ...intro({
          eyebrow: 'Browser check',
          title: ['One switch to', 'flip in Brave.'],
          lede: el('p', {}, 'Brave can do what Magpie needs, but keeps it switched off by default. Turning it on takes a minute:'),
        }),
        el('div', { class: 'g-status warn' }, alertIcon(), el('p', {}, 'Folder access is switched off in this browser.')),
        steps([
          ['Copy this address and paste it into a new tab’s address bar: ', copyable(BRAVE_FLAG)],
          ['Find ', el('b', {}, 'File System Access API'), ' and set it to ', el('b', {}, 'Enabled'), '.'],
          ['Click ', el('b', {}, 'Relaunch'), ' at the bottom of the page. Brave reopens your tabs.'],
          ['Come back to this page and click ', el('b', {}, 'Check again'), '.'],
        ]),
        actions(button('Check again', () => location.reload(), true), linkButton('Get the desktop app', DOWNLOAD)),
        el('p', { class: 'g-fine' }, 'Or open this page in Chrome or Edge, where it works straight away.'),
        back,
      ],
    });
  }

  if (browser.kind === 'mobile') {
    return page(gate, {
      headerRight,
      progress,
      body: [
        ...intro({
          eyebrow: 'Browser check',
          title: ['Magpie works', 'on a computer.'],
          lede: el('p', {}, 'It saves your library into a folder on your computer, which phones and tablets don’t let websites do. Open this page on your computer in Chrome or Edge:'),
        }),
        el('div', { class: 'g-status warn' }, alertIcon(), el('p', {}, copyable(`${APP}/start`))),
        actions(linkButton('Back to the website', SITE)),
      ],
    });
  }

  // Safari, Firefox and anything else without the API.
  return page(gate, {
    headerRight,
    progress,
    body: [
      ...intro({
        eyebrow: 'Browser check',
        title: ['Open Magpie in', 'Chrome or Edge.'],
        lede: el(
          'p',
          {},
          `Magpie saves your library straight into a folder on your computer. ${browser.name === 'your browser' ? 'This browser doesn’t' : `${browser.name} doesn’t`} let websites do that yet, but Chrome, Edge, Arc and Opera do.`,
        ),
      }),
      el('div', { class: 'g-status warn' }, alertIcon(), el('p', {}, 'This browser can’t save into a folder.')),
      steps([
        'Open Chrome or Edge. Both are free, and you can keep using this browser for everything else.',
        ['Paste this address: ', copyable(`${APP}/start`)],
        'Follow the same steps there. It takes about a minute.',
      ]),
      actions(linkButton('Get the desktop app instead', DOWNLOAD)),
      back,
    ],
  });
}

// ---------- 3. choose your folder ----------

function folderSteps() {
  return steps([
    ['Click ', el('b', {}, 'Choose folder'), ' below.'],
    ['Go to ', el('b', {}, 'Documents'), ', make a ', el('b', {}, 'New folder'), ' and call it ', el('b', {}, 'Magpie'), '. Already have a Magpie folder from the desktop app? Pick that one.'],
    ['Click ', el('b', {}, 'Select folder'), '.'],
    [
      'Your browser asks to let Magpie view and edit files there. Click ',
      el('b', {}, 'Edit files'),
      ' (or ',
      el('b', {}, 'Allow'),
      '). Magpie can only see the folder you pick.',
    ],
  ]);
}

function chooseFolder() {
  page(gate, {
    headerRight: stepCounter(3),
    progress: { step: 3, of: STEPS },
    body: [
      ...intro({
        eyebrow: 'Your library',
        title: ['Choose where your', 'library lives.'],
        lede: el('p', {}, 'Pick a folder just for Magpie. Everything you add is saved there as ordinary files, sorted into real folders.'),
      }),
      el(
        'div',
        { class: 'g-why' },
        el('b', {}, 'Why a folder?'),
        el(
          'p',
          {},
          'Your references stay on your computer, never on our servers. You can open the folder in File Explorer or Finder, back it up or sync it with iCloud or OneDrive, and the Magpie desktop app can open the same library.',
        ),
      ),
      folderSteps(),
      browser.mac && el('p', { class: 'g-note' }, `On a Mac, you may also be asked to let ${browser.name === 'your browser' ? 'your browser' : browser.name} use your Documents folder. Click OK.`),
      el('p', { class: 'g-note' }, 'Your browser won’t let you pick a whole drive, your home folder or system folders. A new folder inside Documents always works.'),
      actions(button('Choose folder', () => run(pickForSetup), true)),
      el('p', { class: 'g-fine' }, textButton('Back', browserCheck)),
    ],
  });
}

async function pickForSetup() {
  const found = await inspect(await pickFolder());
  if (found.kind === 'library') return finish(found.dir, 'found');
  if (found.kind === 'empty') return finish(found.dir, 'new');
  hasOtherFiles(found.dir, () => run(pickForSetup));
}

/** The picked folder already holds other things: never mix the library into it. */
function hasOtherFiles(dir, pickAgain) {
  page(gate, {
    headerRight: mode === 'setup' ? stepCounter(3) : null,
    progress: mode === 'setup' ? { step: 3, of: STEPS } : null,
    body: [
      ...intro({
        eyebrow: dir.name,
        title: ['That folder already', 'has other files.'],
        lede: el('p', {}, `Magpie works best in a folder of its own. It can make a Magpie folder inside ${dir.name} for you, or you can pick another folder.`),
      }),
      actions(
        button(`Make a Magpie folder in ${dir.name}`, () => run(async () => finish(await magpieFolderIn(dir), 'new')), true),
        button('Choose another folder', pickAgain),
      ),
    ],
  });
}

// ---------- 4. done ----------

async function finish(dir, how) {
  await rememberFolder(dir);
  if (mode !== 'setup') return location.assign('/');
  page(gate, {
    headerRight: stepCounter(4),
    progress: { step: 4, of: STEPS },
    body: [
      ...intro({
        eyebrow: how === 'found' ? 'Library found' : 'Library ready',
        title: 'You’re all set.',
        lede: el(
          'p',
          {},
          how === 'found'
            ? `Found your library in the ${dir.name} folder. Everything in it is ready to browse.`
            : `Your library lives in the ${dir.name} folder. Everything you add is saved there, sorted into folders.`,
        ),
      }),
      el(
        'ul',
        { class: 'g-tips' },
        el('li', {}, el('b', {}, 'Add anything. '), 'Drop, paste or press + to add images, fonts, PDFs, links and notes.'),
        el('li', {}, el('b', {}, 'Let it sort. '), 'Add an Anthropic API key in Settings and Magpie files new things into folders for you. It’s optional.'),
        el('li', {}, el('b', {}, 'Come back any time. '), 'Bookmark ', copyable(APP), '. If your browser asks to allow access again, choose ', el('b', {}, 'Allow on every visit'), ' to go straight in.'),
      ),
      actions(button('Open Magpie', () => location.assign('/'), true)),
    ],
  });
}

// ---------- log in: open an existing library ----------

async function openLibrary() {
  const current = mode === 'switch' ? await savedFolder() : null;
  page(gate, {
    body: [
      ...intro({
        eyebrow: mode === 'switch' ? 'Switch library' : 'Log in',
        title: mode === 'switch' ? ['Open another', 'library.'] : ['Open your', 'library.'],
        lede: el(
          'p',
          {},
          mode === 'switch'
            ? 'Pick another Magpie folder, or start a new library somewhere else. Your current library stays where it is.'
            : 'There’s no account to sign in to. Your library is a folder on your computer, so logging in just means choosing it again in this browser.',
        ),
      }),
      steps([
        ['Click ', el('b', {}, 'Open my Magpie folder'), '.'],
        ['Pick your ', el('b', {}, 'Magpie'), ' folder, the one with your library’s folders in it (usually in Documents).'],
        ['Click ', el('b', {}, 'Select folder'), ', then ', el('b', {}, 'Edit files'), ' when your browser asks.'],
      ]),
      actions(
        button('Open my Magpie folder', () => run(pickForOpen), true),
        current && button(`Back to ${current.name}`, () => location.assign('/')),
      ),
      el('p', { class: 'g-fine' }, setupLink()),
    ],
  });
}

async function pickForOpen() {
  const found = await inspect(await pickFolder());
  if (found.kind === 'library') return finish(found.dir, 'found');
  page(gate, {
    body: [
      ...intro({
        eyebrow: found.dir.name,
        title: ['No library in', 'that folder.'],
        lede: el('p', {}, `There’s no Magpie library in ${found.dir.name}. Pick the folder that has your library in it, or start a new library.`),
      }),
      actions(
        button('Choose another folder', () => run(pickForOpen), true),
        button(found.kind === 'empty' ? `Start a new library in ${found.dir.name}` : `Start a new library in ${found.dir.name}/Magpie`, () =>
          run(async () => finish(found.kind === 'empty' ? found.dir : await magpieFolderIn(found.dir), 'new')),
        ),
      ),
      el('p', { class: 'g-fine' }, setupLink()),
    ],
  });
}

// ---------- errors ----------

function problem(err) {
  page(gate, {
    body: [
      ...intro({ eyebrow: 'Something went wrong', title: ['That didn’t', 'work.'], lede: el('p', { class: 'g-error' }, err?.message || String(err)) }),
      actions(button('Try again', () => (mode === 'setup' ? chooseFolder() : openLibrary()), true)),
    ],
  });
}
