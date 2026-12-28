// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long Renault Kangoo.
import { FRAMES as SHORT } from './kangoo';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.528, sections: [[0, 2.528], [2.468, 4.911]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: true, dist: 2.01, eye: [3.682, 1.45, 2.95], fwd: [-0.03767, -0.23212, -0.97196], du: -0.001, dv: -0.0003, lines: 'body!goBsW5B4C1BsJZ0D/GygBxB0hB8DghBMiDOiHsBsC+BSqCNiCAyEDyEC0EAgSCiSGiSKkFCqMqB+DhDqDzCRlEU1D2BxJsGlHiJjD6Cf8CjB+CT0QrDoPiF0GwQiByCY0CS2CSsCJ6CwBiCaiBkBWqBO6DmBoKNyD5BkHtDtDzFjBxFTnDJpDCpDE7CO1CM5CmB1I+BvIC3IA1FTzFlBxF1BjItD1HpC/HxBnFnBrFtBnFVpCNtCdlCX5BnBzBtBpBtF9E9LpBjHXpENtEEpEDnIFnIDlIA/aA9aU/aoB5FK7FK5FKnDG9DJ/CqB|taillights:ghHqnCzCWrCkBtCmBvEkChEmCO4FI2CuBqCS0CQuCLoFW4BY+BuK+EmCQ|bumper_rear*3581,1079,,:42GmnDPiFpC8FlEoDhC0BxCanCmBlD0BhDgC5CmC|wheels:gtE47DrEsEnCqGHkGFgEMiEuB4DqEyLwMoG+L7BoFZgFpC+DzDyMpL3DvT/MtJlF3DzG7BrGO|slide:glEsSHCFCHCjBqrBjBorBhBqrB' },
    rl: { land: true, dist: 1.62, eye: [5.849, 1.45, 2.119], fwd: [-0.6896, -0.23526, -0.68491], du: 0, dv: 0.0003, lines: 'body!6mBq3CAyHW0HmBuHK2BCmCawBGQKKOKqC8B2D2B0CyB2DmC6DkC4DkC4Be4BmB6BUyBSmCGyBZ4F7C3HrO4LlCwDX0DoB+C+BsJ+F2HsSoDsKiBsDc+F+B0CqCiD+DyBoD2B6DgCgEoCsEJuDHoDlCgDxBwKlFmK5F2JvGqH7E+WjP0BlIS9CpB1CV3CP3BH3BC5BCjIuC5HKjIK9HjB7HpCxHvB7E/BxEpB7EzB1FNjHrEtEhFhFnJxB3GxB3Z9F1ajBja+DrFapFgBpFmB/CW9Cc/CSxBIzBExBI1EcxEkBxEoBpBK5BEhBerBmBnB+DX4BzGkQxDoRAuR|taillights!myE8rC1DpBxE2BxDmB7H0CzEyFJqIDkCKgCGkCG8BRgCS6BuC6HsMoM4IxEqB1CN1EGhDKrHCrHDrHDpDEvDNnDHpBLnBVlB|bumper_rear*,,2020,1800:0xGwxD7C0DtE+B5DyC3DyCvD+C5DuCvJmGnK+E3KwD5CcrD0B9CZTVRTLdVhCExCFlCJnDNnDHnDF/BEhCJ/B|bumper_rear:o+DwwDT6ClBuC3BsCnFsHjF3BpHsD|wheels:89CyyDrEuB7EkB5CgE1HgLwKggBqOgBoGOyFvE4EtD|doors_rear<:q9FwZ3B2KmD0KsCsK0BsHsBsHMyHMwHVwHhBuHjB8HvB6HI+H|slide:wzCkWEGCICGY2jB7S+iBkLyjBRHTFRH|doors_rear>:oxFoW5BkLiDiLuC4K2ByHwByHU2HUuIPwIduIjB6JzB+JwB8J' },
    rear: { ...SHORT.frames.rear, eye: [6.817, 1.45, 0] },
  },
};
