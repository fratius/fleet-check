// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the Renault Master, 6.9 m.
import { FRAMES as SHORT } from './master';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.23, sections: [[0, 2.23], [2.23, 3.872], [3.732, 5.635], [5.234, 6.876]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.76, eye: [3.051, 1.45, 2.771], fwd: [-0.00033, -0.06255, -0.99804], du: -0.0006, dv: 0.0011, lines: 'body!gIkaNUHODYL0DYqFG6DOyIMyIG0Ic+kBrBilBxD6kBtB+N1B+NhC8NN2CpB2DmByCSMMIWEwBI0BJwBAkDDkDAkDD0KF0KH0KF8rBX8rBf8rBnBwFHwFFwFH6CDgFQsCrBsB3CVpFAjDA/EA/EAhFApqBArqBArqBAtLAvLAvLDtDWzJrBzC/CzB3RoBxEE1pBkB3pBiB1pBezKIzKIxKGpDCnDEnDCxBAzBHvBIZENITM|slide*2527,349,,:m/E6VMCKCKC8F0jC8BgkCpC8jC' },
    'left-2': { land: false, dist: 2.05, eye: [4.684, 1.45, 3.058], fwd: [0.00034, -0.09011, -0.99593], du: 0.0001, dv: -0.0007, lines: 'body!hS+bpBwCSwIAoDA4JA4JA4JA4kBA6kBA6kBAiEVgQsB2CsCoByJdoDDuYTwYTuYVqFFqFFsFF4CDgDG4CRoBJqBRkBZ0DvCL3EgB5DuD1M0HlLgN7DkEnBoERoEA6CAgDC4CUsL0CuIyJ8EkK4ByDcwGgDuCsD2CiHNmEAiDCwGQyCpBsBzCV5JAvDAlJAnJAnJAllBAnlBAnlBAhEUhQtBzC9BfnCMjCFzBDxBHzBDhGAjGUjGKvuBqCvuB6BxuBoB9LK9LK9LI7DCjNN3CwB|wheels!usDslGAyG2BiH2DwFkJwNqT4C0MpKkFnEsD/FezGmB3HnCxH3EnG3D9EzErE5FpCrR5G9SwMA0S|slide:4L2ahDm7BqBs7B2Fg7B' },
    'left-3': { land: false, dist: 1.63, eye: [6.049, 1.45, 2.625], fwd: [-0.02931, -0.03741, -0.99887], du: 0.0005, dv: 0.0009, lines: 'body!/RmUtB0CUsPAgEAgkBAgkBAgkBAqIAoICqIAwDR2EUqDEaIMSUmCSiFrCyCVgKxC2KDyJiE2KyE0GiIsGoJ+B6CiCyCuBmD6BkECgG8D+CgF4D6PtBwGA8RD8RS6RqB+FM+FQ+FSmFQ+FwBkF1B4BRyBjBmBvB+BpCoBlDG/CE7BR9BL5BP7CN5CN5CXrFVtFJtFD5BE5BD5BDtBJrBDtBF9EQ/EE7EGpJCpJHpJVpd1Cnd3E9cnBzHrBxH9BtHV3CR5CjBzCnB/C7B5CxCjC1CnCnDvBrDZxKtC/KU3KCpQEnQMnQU1We1WuB1W+BvDKpLOvCsB|taillights:mwF+7DlCC9B0BjB8BxCsEbqFjB+EzCmM5BuMfuMJ4DhByFwBuDgDuBmJlB6C7B|bumper_rear*2832,2425,,:4hF+/FZmCfkCZmChCuF1ByFhFwD3BmB9BQ5BeTgCSoClB+BvC+DvGhC9ByEb+BGwCFkC|wheels!3SghHAoHAoHAoHA+CV0EkB0C2BgEwGyE4D+BsOwHyR7DyKnMsD9DsC3EiC3EgC1E4B7EOjFkCrWlUpR5VgFrGwBtFwD/EiEhDuCrGgFhB4DXwCOiDAyC' },
    rl: { land: false, dist: 1.59, eye: [8.147, 1.45, 1.746], fwd: [-0.75557, -0.04713, -0.65337], du: 0, dv: -0.0008, lines: 'body!3S87DA8JA8JA8JCgDAgDAgDAyBF0BIyBCYIWQSsByBoE8C+BUqBQuBCoBVoFxC/D5KyFvBsBNwBcgBcqCkCSmFciDuBoFuBoFyBoFWuCQ4CgBsC2B+D8D+C8CiD0D4DwD8DsD+D2CiD0CmDyCmDqDkE6C6EiFmC2CmB8CG8CNgDN+Cd+Cd2BR2BN0BTwFhCsF3CqFtC8M7F4MlGyMtG6HhE4HjE2HnEyDhCiE5BmDxCiC3B6BjCa1CoB/DlBrENhEP9DL/DH9DF1EO3ECzEE3IH3IR1IjBpSvCnS5D/RnBxFZnG5C/EzB5CnCzCxChC5DhDzEtCnEtCrRzJ5S7GvT5DvGpB7G1BvGmC/I+CjHgHhH+F3HwGzHyGxH2GvF6EtF8EtF8E7C0C5C6ChDuC/B0BnGsDdgCZ8BOgHAsCDuLAwLAuL|taillights!wuB87FgE+DuJK6EvCwBjDhBlKF9DJzLNzLNxLF3DM9IzB9CpDpBlFIpCgDnB0BXoCN+BfsEL0ERwElB4KV8KF6KDiDN6FU2C|bumper_rear*1030,3038,,:wvB48FLsBHuBLsBjBiE3BwEnCwDvBuC/BqChCiCXWlBURcNSCUDU|bumper_rear:gpF8zF/D0DhFiB1EqChGgD/FmDjG+C7MkGjNwFtN+E/DuB/DuBhEqB3BS7Bc5BIvBI1BJrBVlBTjBhBTjBTjBHnBNlBXpCbrCbpC7BlFpC/EjCjF|wheels:oHgnFhC0BzCiBlBuCrDgHiC0e8HmDsDsBiH1C+C3BuBdoBnBsBf|doors_rear<:wnEyhBHDHAFAUm2BWk2BUm2B|doors_rear>:iiE8eW63BW43BW63B' },
    rear: { ...SHORT.frames.rear, eye: [8.941, 1.45, 0] },
  },
};
