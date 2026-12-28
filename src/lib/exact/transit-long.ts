// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the Ford Transit, 6.7 m.
import { FRAMES as SHORT } from './transit';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.277, sections: [[0, 2.277], [2.277, 3.833], [3.693, 5.249], [5.109, 6.666]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.8, eye: [3.055, 1.45, 2.819], fwd: [0.00091, 0.00446, -0.99999], du: -0.0002, dv: -0.0006, lines: 'body!uHqZZ+CYkFEkDOgJOgJMgJ+B0nBkC2nBqC0nBckOcmOckOIoDA8IkBwCsCesDT0CAwGCuGAuGCweEueGueEoQCoQCoQCwDAwMWsCpBuB3CX5KA3DAlNAlNAlNAjwBAlwBAjwBA5FA5FA5FAjDUpGtBzCtCpBxGU/CD3ID3ID1IAlcAjcKjcWxIGxIGxIKtEEzEHrEUrL0B/K2C9JgG3BiBhCetBsB' },
    'left-2': { land: false, dist: 2.03, eye: [4.471, 1.45, 3.088], fwd: [0.00128, -0.04863, -0.99882], du: 0, dv: 0.0009, lines: 'body!/RmLtByCU2JAsDAoLAoLAoLAmqBAmqBAoqBAkFAmFCmFA+CX+EqB0CMGIGQE+BSwCLiCA0ECyEA0EAgSEgSCgSAwEAuECuEAsCAuCGqCLoBJoBNgBX2DvCNvEgB5DyD3NsIlL0OxC6FhB4GC2F0BuLoDuJwJuE8K0BgEK+G+DsCaQgBKgBGoCKuCJqCC4EA6EA6EAwDD4NQqCrBqB1CVhFAhDAnFAlFAnFAlqBAnqBAnqBAnLAnLApLAxDU5JtB3CjD5BrOarEA7KC5KC7KAhvBIhvBGhvBEnFAlFAnFArDA7GV3CwB|wheels!25C4wGAiU2RsP+TrFmG1BwF5D8DjF2D7EkC3FKhGM5GnCvGzD5F/C3E1DrE7E9C9NpI7SwF9G2OpC8EZuFAsF' },
    'left-3': { land: false, dist: 1.82, eye: [5.879, 1.45, 2.87], fwd: [-0.04707, -0.00642, -0.99887], du: -0.0001, dv: 0.0009, lines: 'body!/R6NtByCU+PA+DA8kBA8kBA8kBAqJAqJAoJAqDP+FUgDEUGIKOkCS0CboCD2FH2FYqFkCgH4C6FgFqEkGsBgCkBkCsBgCmCqDwCmD6ByDgC4DYkF8DqC+DsC8HXyECmFEmFEkFGsQOsQOsQU0IKkJgGsIjCuDdwCpCuCzC2E9EkDpGQ9GIhETlElB7Df/CpB3CFnDFtEIvEAvEArJPrJPrJF9CC/CH7CLzDVzDRzDdxGbzGbxGrC1ThC3TzB3TR3GF7Gd3GLjCTjCNlCR7CH9CjB3ChBvCxBpC/B5BvClCjDzBlDXhJhC1JYnJCxPCzPIxPOpUSnUanUiB/CG/CG/CE/BEjCP5Bc|taillights:88EuhEPVLLTPlDKxDqChBkDZuCiB0IIgDUuJWsJasJK8DAkFY2DGeKUQWuFXZvFchEU/CgB5CEjD|bumper_rear*2560,3023,,:63Eq9F5EF5EW5EGpDG/EX/CqBnB8CUqDEiDSiM7B2L7B+L|wheels:qF0+FnCGnCEnCOzFoBvH4DpE4DRsDK0DAuDAwGAyGAyGA+FA+FAgGAkDLsDSiDyD6CoFoBwEMyOmB6KpIwH5L0D1FwCxFqBzG' },
    rl: { land: false, dist: 1.83, eye: [8.048, 1.45, 1.858], fwd: [-0.76761, -0.00916, -0.64085], du: 0.0001, dv: -0.0006, lines: 'body!8CslF4BQmBoBY2BgBoCF6COuCYkEmBiEyB8DiDyH2E6G8F2F4D0DiEmDwD+D0EmFSuIwGwD8G2DgKpDkH3B4U7EmUlHkTrJwEnCuErCsEvC8G7DmL3FgB7IOhE3CvDH/DFhDOlDChDG3GA5GD3GJjWvBhW5C9VVjFXlFbjFN3CJ9Cb3CZ3CtBzC3BpCzDzEvExD3ErDrM7I3N3GxOpEnG7BrGdpGxBhGvBhIlDlGyBtEmBrD4DrD8ClD4CnD6ClD6C7LyK1L6KvLiLxFoF7FmFjF2F/BkClC2CpByCPcLeDeH8BK8BC8BCwECwECwEEqNCsNAqNAsDAsDAsDD4CH8CY2CmB6D4D+C0DqBoH0CJnJuFpB|taillights!i0B++F2CoB0Jd0CvBqB5CXlFDlDDjHHjHJlHH5FL5FL5FFtCI9CbrC5B1E5FtC1EiB1CSvCoBjB0CfmCM8CDqCNoOgBoOsCgOQkDG8D2B4C|bumper_rear*1060,3043,,:2yBs7FxD7BjEvBhEItEwE8BuKP+FLoEvBmEaqE|bumper_rear:+jFu4F7CsDjEqC3DsCnDiCpDmCvD2B7EsClF8BhF8BrNiF3NiE/NkD9CU9CU/CSnBGpBOpBAzBA7BVpBhBhBZZlBJnBTvCMvEH5CP/ElB9EP/E|wheels:oG2oFpBmCvB2BVyC1BiHOoZkH4DgEkC6H3DsDjC|doors_rear<:w4DmduE05B4Ey5BkFy5B|doors_rear>:i/DygBAECECEsEs3B4Eq3BmFq3B' },
    rear: { ...SHORT.frames.rear, eye: [8.766, 1.45, 0] },
  },
};
