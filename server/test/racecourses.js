// Test-only race courses: no course is open to players yet, so the race tests add these to the registry the Worker
// reads. The gates are real campus coordinates, spaced like a real course.
import { COURSES } from '../../src/activities/races/coursedata.js';

export const LOOP = {
  id: 'test-loop', name: 'Test Loop', loop: true,
  gates: [[-544.9, -387.5, 29], [-538, -335.5, 28], [-465.1, -199.5, 29], [-391, -64.1, 28], [-266.6, -52.4, 118], [-197.2, -136.6, -154], [-269.4, -273, -151], [-342.4, -408.9, -151], [-407.9, -547.1, -175], [-540.2, -497.7, -62]],
};
export const LINE = {
  id: 'test-line', name: 'Test Line',
  gates: [[-728, -668, 116], [-652, -705, 153], [-668, -800, -132], [-742, -805, -112], [-795, -850, -162], [-770, -955, -127], [-822, -925, -27], [-803, -768, 30], [-760, -735, 52]],
};

for (const c of [LOOP, LINE]) if (!COURSES.some((o) => o.id === c.id)) COURSES.push(c);
