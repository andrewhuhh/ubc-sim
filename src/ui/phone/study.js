import { STUDY } from '../../net/protocol.js';
import { ICONS } from './icons.js';

/** The Study app: pick a focus length and start a session (activities/study/study.js). */
export function studyApp({ study, close }) {
  let mins = STUDY.mins[0], el = null;
  const render = (msg = '') => {
    el.innerHTML = '<div class="ph-study"><div class="ui-seg">' + STUDY.mins.map((m) => '<button type="button" data-mins="' + m + '"' + (m === mins ? ' class="on"' : '') + '>' + m + ' min</button>').join('') + '</div>' +
      '<b class="ph-study-time">' + mins + ':00</b>' +
      (study.left <= 0 ? '<p class="ph-study-line">No reward today</p>' : '') +
      '<p class="ph-study-line">You can\'t stop it early.</p>' +
      '<button type="button" class="ph-go" data-start>Start</button>' +
      '<p class="ph-study-msg"' + (msg ? '' : ' hidden') + '>' + msg + '</p></div>';
  };
  return {
    id: 'study', name: 'Study', icon: ICONS.study, color: '#2f7d5b',
    render(root) {
      el = root;
      render();
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.mins) {
          mins = Number(b.dataset.mins);
          return render();
        }
        if (!('start' in b.dataset)) return;
        b.disabled = true;
        const why = await study.start(mins);
        if (why) return render(why);
        close();
      });
    },
    onOpen: () => render(),
  };
}
