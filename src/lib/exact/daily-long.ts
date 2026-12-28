// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the Iveco Daily, 7.3 m.
import { FRAMES as SHORT } from './daily';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.295, sections: [[0, 2.295], [2.295, 4.067], [3.927, 5.7], [5.56, 7.332]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.94, eye: [3.181, 1.45, 2.937], fwd: [-0.00242, -0.0189, -0.99982], du: 0, dv: 0.0006, lines: 'body!iNkbjBuCKgFF6CR+IN+INgJ3BwrBTyrBSwrBC0HGyHEyHC4CPiEewCkCY2EZwCD6IL8IH6IJqlBfqlBRslBDyJAyJA0JC+DA6La+C1BuB3CXxSAtEArqBArqBApqBA5KA5KA5KAlDAlDAlDA5BE7BL3BFVHLLTxClBvEU7CCnGAlGEnGChqBSjqBuBhqBoCpDGjDLpDDrGFrGEpGA7CDnERzCc|slide:2qEwXHEHCHCqG2iCwDgjCUgjC' },
    'left-2': { land: false, dist: 1.94, eye: [4.813, 1.45, 2.96], fwd: [0.00004, -0.06557, -0.99785], du: 0, dv: -0.0015, lines: 'body!/RuNvB0CWqFAiDA4EA6EA6EA2pBA2pBA4pBAsKAuKAuKAkDAkDAkDA4BF8BK4BCUIMKS4CqBoFXkDA+FA8FD+FAgQDgQDgQFqEAoEAqEAgED8FayDhCiF9CR5I4BjFwF7PiS9G2P0BoNuBsI0IqEkMoBwDC+E6D6BiDuBiEZoDDsEDqEFqEF4DF8NGwCrBsBzCV/JAvDAzKAzKAxKA7oBA7oBA5oBAxFAvFAvFArCM5CTnCFRHJHN/CxBvLe9DCnMGlMInMG7uBc9uBa7uBazFEzFC1FE/CClGRtCqB|wheels!u/CwuGCyGkByGwD2F2KsRoZqCoN7P4DvEuCxFU5Fe5HpCtHpEvGrDhFhExEtF9C7NvHjSsFpHgOtC0EfmFAmF' },
    'left-3': { land: false, dist: 1.8, eye: [6.439, 1.45, 2.803], fwd: [-0.02356, 0.00884, -0.99968], du: -0.0002, dv: -0.0004, lines: 'body!/R0XtByCWiJDsDAwKAyKAyKA8eA+eA+eA0HA2HC2HAwCRsEWqCESGMMMaeoBSeY+ByB4B2B2B6B0D8DkDsEuC4E6ByDqB2F+CyC0DkD8JnB6EA4aJ6aL6aTwIFyIHwIHuEFyEGsEPgFT4E/B2EzBoDlBsDdsDX6CTmGD6B7BkBjBUzBGzBe1IrL9D9C/GjB1COzCE5CCxCAxCCxCQ7oB1D9oB5HjoBpBpGrBpGtBpGZlDRvDrB/C3BzDxChDzD7B/HnE3Je1II1FGzFGzFErNOpNMrNM1RQ3RQ3ROvEE1QL/C4B|taillights:8kF44DHFDJHDTJbKTGpDkBxCyCdqDjB4DMuEF8DN6JH6JC8JAmCNgIgBwByBqC4HSwCR|bumper_rear:ykFy+GO1ErB7Ea1EU/DyCrDS/D|bumper_rear*2671,2540,,:k7E20FVKXGPUhBoB5B8HF8BH4CM6CC4CE+DFgEI+DIyEQwEAyE' },
    rl: { land: false, dist: 1.62, eye: [8.608, 1.45, 1.751], fwd: [-0.75716, -0.00392, -0.65322], du: 0.0001, dv: -0.0006, lines: 'body!3Sy6DAqNAqNCsNAwCRqIc8BMcaQaOmBUsBOsBCsCC8CpBgC6B6C0CSmGwCqD0CwDuDkDkDiDoGsG0GgG8G0F6CqC6CwCiD+B2BgB8BW6BU4DmB4DM8DP+CNqDlB+CasG6B9C+IqLdgGRiI1EwFzCoNnGmNtGiNzG0GrDyGrDyGvD+CxBsDrB2ChCkBbejBQrBiCzF3IVxB5EVlCSnCGlCGtCCrCErCK/IC/IJ9IXjZnD/Y1FvYZpDbrDbpDP5BL9Bd1BjEhH1W5K/H5DlNrGxNrF7NtE1DnBlE/B9DMvDMvD4B5CiCvC6BnCkCpCgCnE4DnE2DnE4DnN8LlNgMhNmM7C0C7C4C9CyChBe3BaToBfgCQuGAuCAsKAsKAsK|taillights!qmC+4FwB1DVhHAjEE3MF3MJ3MDnDK3InBtCpBRnBAtBFzFPhG4BrC2FPkBEmBFmBJ2CJ2CH2CPqIRqITqILmFLoFNmFFyBRsCCwBCSGQIOmD0F6NrB2E5C|bumper_rear*,,773,2923:2hC2kHMtBIxBYpBqBpC0ClB0BhCIpCf/BDpCJlEcnELnELjFzB9EbhF|bumper_rear:qwB22FZuBVwBbuBvBuC3BsCf2C7ByFSqGP4FLyElB0ESyE|doors_rear:82DyhB8Du8B6Du8B8Du8B' },
    rear: { ...SHORT.frames.rear, eye: [9.253, 1.45, 0] },
  },
};
