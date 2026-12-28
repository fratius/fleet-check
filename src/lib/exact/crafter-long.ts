// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the VW Crafter, 6.8 m.
import { FRAMES as SHORT } from './crafter';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.497, sections: [[0, 2.497], [2.497, 4.031], [3.891, 5.425], [5.063, 6.819]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.66, eye: [3.264, 1.45, 2.66], fwd: [0.00134, -0.04481, -0.99899], du: 0, dv: -0.0006, lines: 'body!qIiOTgCOqCEgCGsDEqDGqDS+MKgNG+MM4mBxB4mBvD0mBnB4NxB4N3B4NN8CzB6GoBsCUKMIYEyBG2BF0BAqDAqDAqDC6KA6KC4KCsrBEqrBGqrBGyEA8Sa6CxBsBxCV1GAjDA1FAzFAzFAnwBAnwBAlwBAtMArMArMA3DWjMvB1C3CpB/EShDAhGAhGDhGAvoBAvoBUtoBoBrLMrLOtLOrDElHJ7CmB|slide:6wF8JLCLCLC2FwsC2C4sCN4sC' },
    'left-2': { land: false, dist: 1.66, eye: [4.658, 1.45, 2.666], fwd: [-0.00047, -0.0454, -0.99897], du: -0.0002, dv: -0.0007, lines: 'body!/RmLvB0CWwKAyDAgNA+MA+MAyvBAyvBAyvBA8FA+FA+FAkDXuFsB6CQIMIUEwDWkERyDC8HC6HA6HCucEucEscEsFAqFAqFA+DA2FawD5BoFzCRnHS9EM7CO7Cc3CqEpNsJzN8M9FiJlEkKN0J0BwCOyF8BiCVQVKPEdU1DP7EA3DA1IAzIAzIAlkBAjkBAjkBAhEUxPrB1CrCpB1FQ7CAhGFhGDhGFjvBVjvBLhvBCxLAvLCvLCjEAnMX/C2B|wheels!+tGwlIQ9CJlDA/CArFAtFArFA7GA5GA7GA1DK5DRzDzB5B/BtB9BvBxIvGjKzD5K6BzGkBpGkD7E0E9LsLL8OkGqO+B0EoCwEkD+DuHoJmMuF8Lb4GP4HrCgF1E|slide:4hBoKxFosCT0sCyEqsCECECGC' },
    'left-3': { land: false, dist: 1.86, eye: [5.934, 1.45, 2.865], fwd: [-0.02631, -0.09486, -0.99514], du: 0.0001, dv: 0.0006, lines: 'body!/R0KJOHKFQRsCM6CAuCDyFA0FAyFA0qBA0qBA0qBA+KA8KA+KAuDVyKsBwC0CqBuJJuDC+DCsIcgD3CqDhDhBjJexEgB7EkCrEwCnEoHhM6KjIwOE2TE4RwL8FmT2BwF1BqJ2F8CgE+BkFhBoEHsDFuDHuDDwHLwHFwHAiEAiEAkECqCAwCKoCR0BNwBdkBpBmBxBU/BC/BEjCVjCLjCTxDTxDRxDVjEVlEDjEA5CO5CG5CM5EK7EI5EW/MG/MN9MV5XtC3XhEvXpBhHhBlL3EvFlF/FhJpBtHdrETxEIrEDpIHpIFpID3aL5aD3aG7IC9IE7IE7CAlGRrCkB|taillights:utFg/DtDXrLF7C0BlB0CMyDF6CJ0GFyGDyGAgDNmDM+CCWGMKS0CgBsLtB2ClB|bumper_rear*2762,2480,,:m7EqnFvCsBrF0DlBsCPeAqBCgBE6BW8BM4BYqDUsDSsDMsCSmClBoClFoDvMjF5BqIL4BFyBY0B|wheels!mc6wGAwGkCqG4DmFiE2FgGkE2GgC6NiE0PjG8G7M0D3GmBxIfxHvC5ThVjMrS8H9FyCxEuE7DkFpE4F1CyGAmH' },
    rl: { land: false, dist: 1.59, eye: [8.101, 1.45, 1.758], fwd: [-0.7526, -0.05624, -0.65607], du: 0, dv: -0.0009, lines: 'body!3Sk1DAkNAkNCkNAyCPoIW+BW6BwCmBsBsB8B+B2BwCuCqBmD4BmDxBmBrD8BhFlBnJiFrD6BnBgCW0BmByC6ByBuDgB8Ce6CMiDS+CkBqGeqGYsGO2DD+DsBwD4BsEgE4CgDuDwC+CiCoD2C4CoFyFkG0FkIW6FOsIrEsFnCmQzG8PrHyP9HqJ5EkJ/EiJnF+DrCwEjCwD/C0BrBsB1BWhC0B1EzC3IPjFR7FM1FE7FGvGAtGHvGRrUpCnU9D/TdvEZxGrC9D7DtG3HvDtGvD7T3KjVpI7V1FlFrB5FnCtFarDSxDsB9C4BzGgEvGqFnG2EjO0K3NiLrNyLvBoB/FyETmBd6BQuHDuCA2LA4LA2L|taillights!+wB6oE9B0DOwkB0BoEkDqCyM8CyC3DcpBT3GA9BD9GA9GC9GAzDYhGrBlD/BpB7KhCzCDjBAdGfM|bumper_rear*1061,2938,,:kxBm1F5IyESkKWwIG+CWgD7B0CtDuBpDvCvDaTcJUHiB|bumper_rear:ioF0rF1BqDpBuDjDoClBapBOnBU5Be3BkB5BgBhN2H3NyGnOqFvDoBvDoBxDkB7BU/BO7BYjCc/BqB/BgB9DiC9IoEnEtBZrBCxBLxBlBvFfxFjBvFhB7E7B3EP9E|wheels:sQkpFpDiBzDQlCgDxF8H+DmlB+JmD0EwB8GhEkE/B|doors_rear<:i+DwhBOs2BiCu2B2Do2B|doors_rear>:q9DkhB8B22B+B02B8B22B' },
    rear: { ...SHORT.frames.rear, eye: [8.929, 1.45, 0] },
  },
};
