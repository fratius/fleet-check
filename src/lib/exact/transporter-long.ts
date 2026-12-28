// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long VW Transporter (from 2025).
import { FRAMES as SHORT } from './transporter';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.422, sections: [[0, 2.422], [2.292, 3.898], [3.398, 5.459]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.94, eye: [3.094, 1.45, 2.929], fwd: [-0.00326, -0.16264, -0.98668], du: 0.0001, dv: -0.0003, lines: 'body!yfszBbyCYwGCgDGuIAsIHuIR2Y/B2YxDuYjB2HpB2HrB0HVsDtB0EDqDAYEMKUSOMGWEoDQuERqDA+HF+HD8HDoZJoZJoZHmIFkIDmIAkEDoEKkEP0BH2BPuBdOLOLMNsDnDwBxH2BrEoC1FqDnFqEpEyCxC6ClCgD9B2BfmDXW9BYlCP/CAnCA1FA1FA1FApTApTApTA5DUtNrB1CrDhCrLSrEDxHHxHFxHFtiBRtiBNtiBFxGAxGAxGAjDAhEV7CkB' },
    'left-2': { land: false, dist: 2.36, eye: [4.423, 1.45, 3.354], fwd: [-0.01669, -0.18129, -0.98329], du: 0.0005, dv: 0.0001, lines: 'body!/Rm3BrBuCUwGAiDD+FA+FAgGAkXAkXAkXAgEV2PqB0CsCoB4MVwDAyPA0PDyPA2EAsLgBsD9CkD3CPpEa1DgCrIqEzIqH3EgJ5F2PKgJwFwE4C2DsEgC8EemCUsCKsCOgDdyDiCwCekBqBYuBK8BOgCH8BA8EC8EH8EP4BH+BD4BPuBPqBbmBd+BzB0BjCYtCc/CHvDG/CYvJKxJAvJA7QpB5QtC1QPpDTnDRnDJxBD1BRvBPpBblBff5B1BrCfrCNrDT/DQtDDjIAhIDjIF3mBL3mBN5mBRvEDlQhBhD0B|taillights:+pF0jD/CvDxFZhE+BpB+CoBuFEsDGyDAyDH0DHyDrB+FuBmDoCcoHbqChBWLONQT|bumper_rear*,,2521,2121:oqF42EdrCjCtBlBlChB9BU/HD1C|bumper_rear:y9EykEtFiK7FlBpJ+CvEsBnE+BvEqB|wheels!msCkrFCmXkf0IqNpS2C5D0BxEC1EClEhB/D1B3D3KxY1jBiIAwb|slide*710,881,,:irBi3BNCLALC3C0oBS4oB2DyoB' },
    rl: { land: true, dist: 1.78, eye: [6.407, 1.45, 2.348], fwd: [-0.67955, -0.1689, -0.71392], du: 0.0004, dv: -0.0001, lines: 'body!8bi8CAiHMgHagHGuBFkCYoBeuBoHgD+Be6F8C6F8C8F8C8CuB+C8BgDgB4BSiCI4BRyGjCxHnT0L/DqDlB2DaiDuBoI6DqHmL2CuImB2DY6DgB4DqB6EgB4E2E2CkGsD8GyCyGuC2CgB8CqB6CQoBIqBAqBJuGhBsE9FyElEqDhDsD9CyD5CwGjF8G3EkHpE+C3B+C1BgDzB0Bd8BVuBlBmBfcrBUtBqBjDD3FKvDwBlUPpUxCjUR5DR7DV7DJ1BF3BR1BVlCvB5B5BtBlDrC/DvB1DtBlKhExKhD3K7B1DV3DX1DAtEDnEiBpEalGkBlGmBjGkB/U6D/U2D/UyDzDU7U+CvBuBjBkBV2DPyBnE0PnCkQAmQ|taillights!ouEqmCTgBJkBFmBLoCCqCDqCJ6EJ8EL8EJiEJiELkEFkCLmCCkCAgBGaOa2CuByJkBiDXoBJkBTchBchBSrBItBO1CJ/CA3CElGAlGDjGArCOlEZjCpC1GjJpDpGwC|bumper_rear*,,2237,1864:o4G65D9BS3Bc7BY7CkB/Ce3CwB3DkCzDwC1DqCjHuElHuEnHqEvCwBjF2D5CGvBElBnBbjBpBzBJjCP9BrBhGNlGAlGA9CMhDH9C|bumper_rear:6rEw0DpF4K/E9CtJcxEOvEezEK|wheels:qjDo1DxBMtBYvBQvEuBpESnD6DhK4LwKohBwQY+CE2ClByCrBwCpB2CtBgCjCuBxBiB7BoB3B|slide:4mCqfCECECE7L4hBnCkjBwI4iBDGDGDG' },
    rear: { ...SHORT.frames.rear, eye: [7.435, 1.45, 0] },
    door: { land: false, dist: 1.95, eye: [3.095, 1.45, 2.937], fwd: [-0.00216, -0.16233, -0.98673], du: 0.0001, dv: -0.0003, lines: 'body!42Ey4DAmFPoFNmFVwKdwKjBwKTgFTiFVgFJuCFyCVsCLqBVoBdgBnBqB3BU5BI3CO9CJ3CCtFCtFCtFCnRIlRInRIvECvECxECrCA1CMpCVzBNrBbfrB1C9DL1LP/E1CndfrdWpdGxGIxGKxGE7CHjDS5CEZGZSRmCpCuKQqDD0XR2XH2XA+EA+ECgFA2CA4CH2CMmBE4BIcgB8BmCb6IFgDLsMGsMasME+BC8BK+BM4CW6CA6C' },
  },
};
