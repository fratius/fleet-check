// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the VW ID. Buzz Cargo saved as a compact van (its side behind the cab in one photo).
import { FRAMES as SHORT } from './buzz';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.279, sections: [[0, 2.279], [2.219, 4.707]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: true, dist: 2.06, eye: [3.454, 1.45, 3.041], fwd: [-0.04957, -0.21736, -0.97483], du: -0.0009, dv: -0.0006, lines: 'body!ujB2RpBuCH8GJkDnDijBoBujB0F4iBS0DoBsKyB2C+BYoCNgCCuDAwDCuDA0QG0QG0QE4EC8JmBsDzDyC3Cb1DOrDuBlLyF9KmKtF8QhJicwD+HwTkB8CYiDMkDOsDZiEgC8CkDwE2MJkE9C8D3CSzFZpE/BjLjB/KSpLOnI+BjIjBpIR/DxB3DnB5D3BzF3BzF3BxFxBrFzBpFvBrFZ3CP/ClBzCdhCvB5B5BnBlDlCnEV3DNzEP1ECzEH3IL3IJ3IH9bT9bD9bQzIEzIGxIKxCC1ELnCU|taillights:s+G4nCzEExESzEGnCE/DL/BUpBMZaRiBSyBoBcoBgB2E8DwFwB+FHuCAoCJmChB|bumper_rear:8+Gg3DrBQrBUrBSvCezCUvCezE6BvEkC3EwB|wheels!wkE2sEA2ViVsNgUlH2FhCkF3DwD/EkDtE6BnFGtFIrGrC/FzDlF9CrEzD7DzE1C3N9HrTyE1HoOvCyEbkFAkF|slide:m8DsQFCHCHCXwtBoGiuBzK8sB' },
    rl: SHORT.frames.rl,
    rear: SHORT.frames.rear,
  },
};
