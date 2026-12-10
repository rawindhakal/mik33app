// The browser / phone back button: step back inside the app, and ask before leaving it.
import { Tabs } from './tabs.js';
import { $$, modal } from './ui.js';

let leaving = false;

// One spare history entry for the back button to consume.
function arm() {
  if (!leaving && history.state?.mig !== 'guard') history.pushState({ mig: 'guard' }, '');
}

function closeTopDialog() {
  const top = $$('.modal-bg, .rb-dot-menu-bg').pop();
  if (!top) return false;
  const closer = top.querySelector('[data-close], [data-cancel]');
  if (closer) closer.click();
  else top.remove();
  return true;
}

async function askToExit() {
  const leave = await modal('Exit mig33?', '<p class="muted">Do you really want to exit?</p>', { okText: 'Exit' });
  if (!leave) return arm();
  leaving = true;
  window.close(); // closes an installed app window where the browser allows it
  history.back();
  setTimeout(() => { leaving = false; }, 1000);
}

export function initBackGuard() {
  arm();
  // Browsers ignore history entries added without a tap, so make sure one follows real input.
  addEventListener('pointerdown', arm, { capture: true, passive: true });
  addEventListener('popstate', () => {
    if (leaving) return;
    if (closeTopDialog()) return arm();
    if (Tabs.active !== 'hub') {
      Tabs.goBack();
      return arm();
    }
    arm();
    askToExit();
  });
}
