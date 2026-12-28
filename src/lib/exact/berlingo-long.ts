// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long Citroën Berlingo.
import { FRAMES as SHORT } from './berlingo';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.487, sections: [[0, 2.487], [2.427, 4.743]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: true, dist: 1.94, eye: [3.578, 1.45, 2.837], fwd: [-0.03437, -0.24014, -0.97013], du: -0.0014, dv: -0.0006, lines: 'body!0iB+Rf+BCyCJmCPyERwENwE/CugBlBygBWwgBEmDLoIgBwCgCY0CPmCA8DD+DD+DA2RH2RA4REyDAyDC0DAgCAmCIgCNqBJqBPiBd2CrCZzDSlD4BlKwFxJ0JtEuG/C8GF8GFsNHkLsH4CuNgB4EVuF8D4D2CyCkEDuDDsGDkG9BsFrDwH1ElEjIO/GQlHejHElHQrV7CrV/FxUtB1EtBlHhE/CtBhB1BVzBXhGzClGdvGd/BJhCR/BHtEPvEErEFtIHtIFtIF5aN5aA5aOnGEpGEnGEtDErERjDsB|taillights:khHqpClCHlCOjBiC3BqD8B4JK+DIiDAiDOgDKiCOqCY+BQmBWaeYUDKFSJ|bumper_rear:mhHq5DvCIpCUrCQtDYvDUtDW5GuBjHiB9GO|wheels!ugEqwECmFsBgF8CsEwNwUqjBjIWvZEhF3B7EvCrEpCjE/C1D/DzC/MvI/SsExGuO5B+DToEAoE|slide:wvDsQqF8sB7EotBvNirB' },
    rl: { land: true, dist: 1.53, eye: [5.617, 1.45, 2.002], fwd: [-0.68661, -0.23507, -0.68797], du: 0.0002, dv: 0.0002, lines: 'body!ktB+b5B4Cd+FZqDlFsW5BkX0B+WE+BAmFcwBe0BgOmH0CsB0DgCuG4EmElCkFxClF/R4LpB0DP4D2B8CiCmF4DgEiFwC8FmCqFc4FwByF4CoKqG8IqK4DqF8B6HoByFvB0DfiDrCkD/BiFlDgFnDgFrDyKjHqKtHkK5HsDzCiFhDiC3DYtBMvBExBKjEnBlEAlEA/COhDG/CIrFArFJtFTvNrCtN7D9MjBzDbhE1C5CjFlFlLtC7GzBhblG/btBvbwD7FY5Fe3FkBlDUjDclDQxBIxBAvBI/EW9Ee7EiB/BOjCE3Bc|taillights!mkEsyCjB0COoEA8CFkHAkHIkHCqDDuDMoDEaEmBQUqByBkED6BLiEZ8CtDiB9DgBzDzBtFN3DRjFJlFCjFAtCQxEzB/B7BpCnJSnCuB|bumper_rear:q1Go0D7D8CvE0BhEwCrE2ChEqDrE4CnJ+F3JmFjKqElCerDgCrCLhFTwDhItD/BVLdAXA1EFzEMzEJxEJtEdvENhELtEE5DvB|wheels:++C00DxFsB3GgB5D2E5IgL2LgiBsO2BmHa0HrGyE5E|doors_rear<:g8FgZkCoiBiCmiBkCoiB|slide:wqC2W5HwjBnEmkBLskB|doors_rear>:iwF8VGEICGCyCwlByCwlB0CwlB' },
    rear: { ...SHORT.frames.rear, eye: [6.613, 1.45, 0] },
  },
};
