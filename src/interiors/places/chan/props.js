import { registerProps } from '../../interior-props.js';

// The Chan Centre's furniture: the hall's maple-shelled seats in plum velour, the choral loft's cushioned benches, the
// boxes' loose maple chairs, the Royal Bank Cinema's crimson seats on black standards, the Telus Studio's lavender chairs
// and the lobby's purple-cushioned benches. Each faces +z (toward the stage when turned).

registerProps({
  chanSeat: (L, { box }) => {
    box(L, 0.5, 0.1, 0.46, 0, 0.36, 0.02, '#7a1f45');
    box(L, 0.5, 0.5, 0.1, 0, 0.42, -0.22, '#7a1f45');
    box(L, 0.52, 0.56, 0.03, 0, 0.38, -0.28, '#d9a45f');
    for (const x of [-0.26, 0.26]) box(L, 0.04, 0.62, 0.46, x, 0, -0.02, '#d9a45f');
  },
  chanBench: (L, { box }) => {
    box(L, 1.8, 0.4, 0.42, 0, 0, 0, '#c99a5e');
    box(L, 1.8, 0.08, 0.42, 0, 0.4, 0, '#6e1f45');
  },
  chanChair: (L, { box }) => {
    box(L, 0.46, 0.06, 0.44, 0, 0.42, 0, '#7a1f45');
    box(L, 0.46, 0.42, 0.04, 0, 0.48, -0.2, '#d9a45f');
    for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) box(L, 0.04, 0.42, 0.04, x, 0, z, '#b98545');
  },
  rbcSeat: (L, { box }) => {
    box(L, 0.52, 0.1, 0.46, 0, 0.38, 0.03, '#a8203e');
    box(L, 0.52, 0.56, 0.1, 0, 0.44, -0.22, '#a8203e');
    for (const x of [-0.28, 0.28]) box(L, 0.05, 0.66, 0.4, x, 0, -0.02, '#202022');
  },
  telusChair: (L, { box }) => {
    box(L, 0.46, 0.08, 0.44, 0, 0.42, 0, '#7a5a8c');
    box(L, 0.46, 0.44, 0.06, 0, 0.5, -0.2, '#7a5a8c');
    for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) box(L, 0.03, 0.42, 0.03, x, 0, z, '#2a2a2c');
  },
  lobbyBench: (L, { box }) => {
    box(L, 2.2, 0.08, 0.5, 0, 0.36, 0, '#6b3f78');
    box(L, 2.2, 0.06, 0.52, 0, 0.3, 0, '#c98a4b');
    for (const x of [-0.95, 0.95]) box(L, 0.06, 0.3, 0.44, x, 0, 0, '#2a2c30');
  },
}, { chanSeat: [0.52, 0.5, 0], chanBench: [1.8, 0.42, 0.48], chanChair: [0.46, 0.44, 0], rbcSeat: [0.56, 0.5, 0], telusChair: [0.46, 0.44, 0], lobbyBench: [2.2, 0.52, 0.42] });
