// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long Ford Transit Custom.
import { FRAMES as SHORT } from './custom';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.429, sections: [[0, 2.429], [2.299, 3.905], [3.405, 5.458]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.93, eye: [3.102, 1.45, 2.913], fwd: [-0.00009, -0.16721, -0.98592], du: 0, dv: -0.0003, lines: 'body!kdqzBLUJODWJoDWwDGoDO0GI0GEyGQwa7ByajEmaxBiK/BgKnC8JRoClB2CekCSMKGWEiDQ6ERoDDqIFoIFqIF8gBR+gBP+gBN6EDqMY2DtCmBZejBUnBwB3COlDgB7CgClGoD1FyE1EyC1C+CpCkD9B2BhBgErBW7BYlCPhDApCA9FA/FA/FA5TA7TA7TA9DU7NtB3CpD/B1IUhEDxFFxFDxFDliBRliBJliBCnJAnJClJAxDC1FPpDSXEPITM' },
    'left-2': { land: false, dist: 2.38, eye: [4.427, 1.45, 3.372], fwd: [-0.01346, -0.18085, -0.98342], du: 0.0005, dv: 0, lines: 'body!/Ri4BrBuCUsGAgDD+FA+FA8FAgXAiXAgXAgEVqPqB2CuCqB6NX4DAoPFoPDoPFwDAwDDwDAgCAkCGgCPmBJmBPgBbiDvCTnEctDiC3H8D1H4GvEwHhFmNbqIqDmGuCoF6E2CmGemCUsCMsCM+CZqDgCuCYegBWmBMuEsByPLwEpB8BT6BlByBnBsBnBqBtBW5BarCA9CMvC4B7Ke/KEhLE9KX/KxB7KXjFnBjFXjFb7FwBnJ7ErE1BxBnCdlCNnDTrEQtDDlIAlIDlIDtmBHtmBLtmBLvEDhQfhD4B|taillights:ypF6mD5CpDhFxB/D8BhB8CsBsFGoDG4DD4DN4DNkEhC0FyB8DqBSsBAwBD+DF2DrBqBjE|bumper_rear*2730,2000,,:s9EqoE1D0D5DiDhFwB9Cc/CO9CenEsBjE8BrEkB|wheels!8rC2qFAmXqfuIgNvS0C5DyBvEAzEC9DhB9DxBzDxKxY1jB+HCub|slide:wsB03BHCHCJCtEmoBD0oBqEmoB' },
    rl: { land: true, dist: 1.81, eye: [6.424, 1.45, 2.36], fwd: [-0.67915, -0.16981, -0.71409], du: 0.0004, dv: 0.0002, lines: 'body!ic09CAyDM8SsBiCcuB2H+C+BeqG+CoG+CmGiDiDuBkD+BmDgBqBOuBGsBN4HlC7I/SwM9C6CVmDK0CkBsKwE4H2O0CuKmB0EAuFkD6DmD8DuGgCuEoC+BiB6BqBgCcuFwC0GKyFtC6D3B8CnD+C7CuCpCwCpCwCnCoI/G8IpGqJtF4CzB4CxB4CvByBZ4BTsBjBebYjBQlBiB5CDlDO9CI1BO1BI3B2C/TnBlXpD7TTzDXxDXxDLrBDtBNpBjDnJ7rB5J3JChEAhEiB/DYpGmBnGmBpGkBjV+DjV8DjV2D1DUrU+CxB0BjBkBR6DN0B9D8PhCsQAsQ|taillights!yvEspCzBmDMqGH2DP6HP4HP6HHgDjBqGqBwC6BeiKoByBjByBjB8ClFQ9BUhCEpCIjCgB7HA/HhB7HHxBA5BTvBRpBhBjBffxDvDnFnC9EgC|bumper_rear*2450,1971,,:+sE45DnEsD3DmCzFOlCElCHlCGvEMxEWvES|bumper_rear:w2Gw7D9BU7Ba9BW7CgB/Ca3CwBnD6BjDkClDgCpG+DnGgEnGgErCwBrCyBrCwBlBYnBepBShBQfEjBAdTXXRhBTjBFpBLnBhC5HtBzJShI|wheels:wiD21DlFkB5FW7DiEhL4LqL2jB0RvBmENiGrDiD7CsBrBkB1BqBtB|doors_rear<:miGmZqC8jBFgkB3C8jB|slide:6kC+fECGEECrEsjBxNoiB+QuiBAEDGAE|doors_rear>:y/FkYGCEAGCqC6kBFglB1C6kB' },
    rear: { ...SHORT.frames.rear, eye: [7.467, 1.45, 0] },
    door: { land: false, dist: 1.93, eye: [3.102, 1.45, 2.919], fwd: [-0.00012, -0.16677, -0.986], du: 0.0001, dv: -0.0003, lines: 'body!k2E0mDAiYpBkYzC+XPwEPoL7CmDhBkBtBWvBKjDWxDNjDC5GE3GE3GErPIpPIrPI1EEpQiBpD5BtD9BLzENvDlE7mBrBnnBY/mBCxCJ7KexBUdgBLeJwDb2DIyDDwFDwFDwFDkVJmVFmVC+DAqRZoCmCOOEQEUKoBHuBCoBE8CI6CE6CSyLKwLAyL' },
  },
};
