import { STUDY } from '../../net/protocol.js';
import { ICONS } from './icons.js';
import { phoneShortcutAttr } from './shortcuts.js';

/** The Study app: pick a focus length and start a session (activities/study/study.js). */
export function studyApp({ study, close }) {
  let mins = STUDY.mins[0], el = null, pending = false;
  const render = (msg = '') => {
    el.innerHTML = '<div class="ph-study"><div class="ui-seg">' + STUDY.mins.map((m, i) => '<button type="button" data-mins="' + m + '"' + phoneShortcutAttr('weapon' + (i + 1)) + (m === mins ? ' class="on"' : '') + '>' + m + ' min</button>').join('') + '</div>' +
      '<b class="ph-study-time">' + mins + ':00</b>' +
      (study.left <= 0 ? '<p class="ph-study-line">No reward today</p>' : '') +
      '<p class="ph-study-line">Leaving early earns nothing.</p>' +
      '<button type="button" class="ph-go" data-start' + phoneShortcutAttr('weapon3') + '>Start</button>' +
      '<p class="ph-study-msg"' + (msg ? '' : ' hidden') + '>' + msg + '</p></div>';
    if (pending) for (const b of el.querySelectorAll('button')) b.disabled = true;
  };
  return {
    id: 'study', name: 'Study', icon: ICONS.study,
    shortcutRoot: () => !pending && el,
    render(root) {
      el = root;
      render();
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b || pending) return;
        if (b.dataset.mins) {
          mins = Number(b.dataset.mins);
          return render();
        }
        if (!('start' in b.dataset)) return;
        pending = true;
        render();
        const why = await study.start(mins);
        pending = false;
        if (why) return render(why);
        close();
      });
    },
    onOpen: () => render(),
  };
}
