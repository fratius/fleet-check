// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long Renault Trafic.
import { FRAMES as SHORT } from './trafic';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.347, sections: [[0, 2.347], [2.217, 3.847], [3.347, 5.396]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 2, eye: [3.032, 1.45, 2.947], fwd: [-0.0001, -0.14771, -0.98903], du: 0.0002, dv: -0.0004, lines: 'body!khB+0BjB0CO2DF6CL2GL2GN0GtB+a3BgbjC8aTqHToHVoHJqDZ0DIqDCWGOKUUMOIYEqDSyETwDAiIFiIFkIF8gBN8gBJ8gBD0DA2DA2DAiCAmCGiCNsBJqBRkBZqFxDMpHiCtFyCvG2EvFgGvDqBZ0BTQzBWlCR9CApCC9FA/FA/FA7UA7UA9UA5DSxOpBxC/CrBrG6BrDKvDMxDJvDAvGAtGCvGA7gBA9gBF7gBJrHDpHArHD9CDrET1Ce' },
    'left-2': { land: false, dist: 2.3, eye: [4.365, 1.45, 3.249], fwd: [-0.03153, -0.17674, -0.98375], du: -0.0004, dv: 0.0001, lines: 'body!/R21BrBuCUyGAiDDgGAgGAgGAyXAyXAwXAqECoEAqEA8CV6DoByCOIIGQEoCS2CLqCA+EA8EC+EAuPCwPEuPIkFCsNkB8DxCgFpDV1G0BhF2BlFsDpEyE9C6DvCoEfwEN0LfgK+DiGqKsBsCmByCc2CWmCCwCyB6B8DyE0W2D4E3DiCzBc1CKxCM3DdhEL5DXnIXrIanI4BzRY1RJ1RDhEFhEHhEDrCAvCPrCR5Cf9C9BlCxC5C3DnB1DRxEXzEIzECtGCtGEtGCpCAnCLpCA7JC7Jc5JMnTWnTOpTEjJEjJAlJDnEDjOb/C0B|taillights:grFk6C5BY1BoBf2B9CkFV8Q2CoFSiBaWgBSUHKFSN|bumper_rear:kpFo+E1HK7HEzHgB9EU7EoB9Ea|wheels!0vC+uFDoX2eoJgO7RgD9D4B5EE/ECjEhBhEzB3D5KlZnkB+HD6b|slide:kpBg1B8BwpBKypBtBwpB' },
    rl: { land: true, dist: 1.83, eye: [6.383, 1.45, 2.387], fwd: [-0.68854, -0.15644, -0.70813], du: -0.0007, dv: -0.0004, lines: 'body!mjB2oBnB2CA6GHoDpB8SD+SoB8SE6BH8EgBqBgBqByGuC8BcsG+CsGgDqGkDmDyBmD4BoDuBkE4ByDrBkBxEwBhGzBrI4HtC0CbiDQsCqBqIwEgGuK4BgJUoDL0DoBkDwB6D6FiFoDyCgEkDgHuEgFYsImBqQvIwHjEiKtFuJxG4IvHkD1CuD1C+B5DgBhCUlCGnCKxDhBtDAvDF/JI/JM9JK/Hc9HE/HAjCJjCDjCFtFQ7GnD1EtD/EtHtCtFhCvP5FlQ5DtQ5BpCJrCNpCClFE7EwB9EoBtFuBtFsBtFsBzS2E1SuE5SkEjDUhDYlDS1CQnDDtCsB|taillights!y6E0lDkB3CRzEAhDExHDxHHxHFrDExDPrDFjBNbTdpEX7FqHlB6DjB8DX+c8BuC4BuCkIhBmCxB|bumper_rear:s0Gu6DlDsD5EsB9DqCzDkCrD0CzDmC7H4EpI+DzIkD3BSvCwB5BTvCZUvDlB5B1BPzBU3BI7BI/BE9BC1EE3ETxElB/CZ5ChB/CVxDZ3DJxDN|wheels:imDo4D7EmBpFW1D4DnK0KgJ4dgO4D4DiBuDfsD3BwCpB0CtB+BhCqBrBc1BkBvB|doors_rear:++FubO6jBQ4jBO6jB|slide:4iCgiBT6gBT4gBT6gB' },
    rear: { ...SHORT.frames.rear, eye: [7.457, 1.45, 0] },
    door: { land: false, dist: 1.99, eye: [3.032, 1.45, 2.947], fwd: [-0.0001, -0.14769, -0.98903], du: 0.0002, dv: -0.0004, lines: 'body!62Ey+CAwb3BubvDobNiDTyI1BkCfoBtBWvBM5CUjDN7CC/FChGC/FChPGhPGhPE1EC3EA3ECtCAxCItCLxBHzBRlBhBfbTlBNlBP1BC3BF3BH9CJ/CJ9CtC7etB/eN9eD9EhB7QqCvD6B5CuKeoDDwaFyaHyaHqDDoMd+BsC4BmCD4eA8E' },
  },
};
