// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the Fiat Ducato, 6.0 m.
import { FRAMES as SHORT } from './ducato-l2';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.183, sections: [[0, 2.183], [2.183, 4.18], [4.04, 6.038]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 2.16, eye: [3.182, 1.45, 3.186], fwd: [-0.00163, -0.03701, -0.99931], du: 0.0003, dv: -0.0012, lines: 'body!2H8nBZyCiB6HEkDS+JKgKE+JOqdpBqd/CkdlByLvByL3BwLNuChBiDiBqCYSSGgBEsEMkGdyEJiKRiKTkKP0nB7B0nBlB2nBP6HD6HD8HDmDAgJUsCrBqBzCTxIArDAnJAnJApJAlhBAlhBAlhBA/FA/FAhGAhDS/FpBxCrCrBnKUpDD/ND9ND/NDhfDhfEhfI9FC9FC9FClDCnDFnDI9DI9Dc9DS3CKvDHvCmB|slide:kkEskBmGo5B2C05Bdy5BLENCLE' },
    'left-2': { land: false, dist: 2.13, eye: [5.035, 1.45, 3.13], fwd: [-0.00786, -0.08687, -0.99619], du: 0, dv: -0.001, lines: 'body!/R2XtBuCUoJAoDAqJAqJAoJA2kBA2kBA0kBAkEX6PsB2CsCqBmNXyDDmODkODmOAwEA6KeqD3CgDvCNjEWvD6B9ImFnIwI5D6G/C2HGqHH0ON8JmFe8PI+DfoFuD6CeamBQkBG+BMgCH+BC8DA6DC6DAoEAqLaoD/BoBZgBlBUtBY1BE7BK5BQlDSlDQlDsExcSjdvD3cb3GjB5GpB3GV1DhB1DR1DnB1IKvQhGzG9ErFzIlB7GdpDNpDDpDHlCHjCPlCFtEJtEGtEAvIAvICtIAhbEhbIhbMxGExGCxGEzCCtDZrCmB|taillights:8yF2qDrEDlE+DxB+DlB8CMsDAgDF2FA2FC2FC4DJiES6DEgBKUQc2CqB+DF8CX|bumper_rear*2865,2456,,:ipFq6E5ED1EkB5EMjHUhHChHc9CMvDKxCyB3C0BtB4DrB4C|wheels:k/BolGcsGUgG4DwFmMgS8b/BmJ7T8CnGK9G3B1GrBnFlChF1DjEhJ9J3P1B9KyH9EsD1D+EpCsF' },
    rl: { ...SHORT.frames.rl, eye: [7.355, 1.45, 1.791] },
    rear: { ...SHORT.frames.rear, eye: [8.151, 1.45, 0] },
  },
};
