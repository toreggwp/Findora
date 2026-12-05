// UI layer for Findora v0.12. Does not touch game logic: it only drives the
// existing <select> elements, so game.js keeps working unchanged.
const $ = id => document.getElementById(id);
const menu = $('menu');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function openMenu() { if (!menu.open) menu.showModal(); }

// Segmented buttons that mirror a hidden <select>.
function segmented(selectId, containerId) {
  const select = $(selectId), box = $(containerId);
  box.replaceChildren();
  const sync = () => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.v === select.value));
  };
  for (const o of select.options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.v = o.value;
    b.textContent = o.textContent;
    b.onclick = () => {
      select.value = o.value;
      select.dispatchEvent(new Event('change', { bubbles: true })); // triggers game.js showSettings()
      sync();
    };
    box.append(b);
  }
  sync();
}
segmented('mode', 'modeSeg');
segmented('goal', 'goalSeg');
segmented('difficulty', 'difficultySeg');
menu.classList.add('enhanced'); // hide raw selects only after the buttons exist

// Open / close the menu.
$('menuBtn').onclick = openMenu;
$('closeMenu').onclick = () => menu.close();
$('settings').addEventListener('click', openMenu);          // "Выбрать режим" on result screen
$('new').addEventListener('click', () => menu.close());     // game.js startGame() runs on the same click
openMenu();                                                 // show the menu on first load

// Mirror the status line into the menu (useful if the catalog fails to load).
const status = $('status'), menuStatus = $('menuStatus');
const mirror = () => { menuStatus.textContent = status.textContent; };

// Feedback for right/wrong taps: vibration and a short shake.
function shake() {
  if (reduced || typeof $('stage').animate !== 'function') return;
  $('stage').animate(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }],
    { duration: 260, easing: 'ease-out' }
  );
}
const vibrate = p => { try { navigator.vibrate?.(p); } catch {} };

new MutationObserver(() => {
  mirror();
  const t = status.textContent;
  if (t.startsWith('Не тот')) { vibrate(60); shake(); }
  else if (t.includes('найден')) vibrate([30, 40, 30]);
}).observe(status, { childList: true, characterData: true, subtree: true });
mirror();
