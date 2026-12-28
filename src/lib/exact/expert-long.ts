// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long Peugeot Expert.
import { FRAMES as SHORT } from './expert';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.476, sections: [[0, 2.476], [2.346, 3.935], [3.435, 5.359]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.94, eye: [3.141, 1.45, 2.867], fwd: [-0.00219, -0.16775, -0.98583], du: 0.0002, dv: -0.0004, lines: 'body!okBg1BfgCCyCHmCRyENyENyEhD6kBJglBwC8kBGmDA+HmByCwCaoDXyCD0GH0GH0GFsURsUPsUN4ED4EF4EDiED4FW0D/B6DhCOtEqB3DctCepCmBpC8D1H6FxG2H/DqGnDiHtBgHHoCDuDW8BTqBvCTrOA5DAhTAhTAhTAvFAvFDxFAtCM7CTrCFRHJJPrCnBlIWjDAlLAlLClLC7eE5eE7eErGAtGCrGAtDAtETlDoB|wheels:y5EihGgDoG6CuGiF8E+I2I+N4BmLhF2CpB4CzBiCjCMxCH1CAzCAtEAtEAtEArEAtEArEAzCG1CNxC3B3BjCrBhCrBtIvFrFP1JQ' },
    'left-2': { land: false, dist: 2.16, eye: [4.391, 1.45, 3.079], fwd: [-0.02682, -0.198, -0.97983], du: 0.0005, dv: -0.0003, lines: 'body!/R2yBtByCU4GAmDAsGAuGAuGAwYAwYAwYAkEVyQqB2CuCoB6JXoDA6MD6MD4MFoEA0IcoD5CyCpCJxDWjDuCpK6FzJmK/D+PhGsTuG4HuPe6BY+BS+BgBoDKyDoD8BgEsCsTjBuFR8FRqHDyD1FgBzBQ7BI7BM9CJ/CA/CDrFDrFHtFTjVxBjVpC/URvERxETvELnCAvCbjCdjCzB3B9BlB7G/D3Nc7HDxHDxHAxHAzZDzZExZKjMGjMGhMGjDCnIPpCmB|taillights:0oFwoDhCnBtCAlCe3BiDOgEFuDF6CH8CJ6CNoDf4DDkDAkBIcQe6CkBiFjB8CjB|bumper_rear:2qF62EtEcxEMtEQ9FW9FY/FQxDI1DCxDKzEO1FgBvEkB|wheels!m5BsvFCiF0B8E8CkE+N8T0hBhIKrZEtG1BzG9DnFjIzKhQvC/KwH1DwC3CsDhC6DpCkExBwEA2E|slide:+tBmxBHAFCHArDsrBKyrBgEqrB' },
    rl: { land: true, dist: 1.72, eye: [6.223, 1.45, 2.258], fwd: [-0.68006, -0.17289, -0.71248], du: 0.0004, dv: 0.0002, lines: 'body!6nBwlBrB+BP0CVoCpC8H1BiIhBmI9BuPM2PyCqPI2BI2DiBoBiBqBmNyFyCkBoCiBoCiBqCiB2D2BkGuDqC1FenCH1CGrCQlF+B7FuF1BgDdoDa0C2BuIsF6GyLwCwJiB8DEsEgCwDqEyH0bwK6Ia2BE2BJyBNiEjBqD5CsDrCuEhDuEjDsEjD4InG0IrGyIvGmDvC8FzD6BxDiClEd5HD3EHlLRlLbjLVxJfxJjBxJP5DFvEhBzDPzBbvBhBnBtDlEtF1B7E5BvPxF1R5DvQQpDErDYnDSrFerFepFexSuDvS0DtSgEjGqBlGsBlGsBrCS3CElCgB|taillights!kxE0xCZkCKkGF2CJiFLiFRiFLsDxB2HgB6C+C4BkMaiDzBObKbEfG5BH7BA3BChED/DF/DDtEGpFXpEHjBPjBRftCrEhI7BtE4B|bumper_rear:m5G66DxBcvBczBY3CqB7CgBzCwBhD8B7CoChDgC9GyEnHmEvH4DlCiBtCyBtCUfIbDfHhCjCe/D3C1BrCvB9KJvDP9FZ5FjB5FtBhDZhDhBhDVvEflFVvEN|wheels:+8Cu1DvFgBrGSjEoE5JmK6I6d+MwE4DoB0DbuD1BkDxBqD1BoC5CqB1BgB9BmB3B|doors_rear<:mkGyZsFyjBakkB7D6jB|slide:wsCsdFEFEDEzL8hB9C+jB+GmjB|doors_rear>:mjGgZwFkkBc0kB7DqkB' },
    rear: { ...SHORT.frames.rear, eye: [7.196, 1.45, 0] },
    door: { land: false, dist: 1.94, eye: [3.141, 1.45, 2.868], fwd: [-0.00209, -0.16774, -0.98583], du: 0.0001, dv: -0.0004, lines: 'body!o2EuqDAiWhBiW/BgWLiEJoKpC+ClBwB5BY7BM5CQ/CH7CEtFGtFGtFG9RU/RS9RM9EE7EE7ECvCC3CMtCRxBNrBZfnB7BtCFjINpDhC/URjVgBjVIlGOnGSlGKrDOrDGrDE9BH9BA9BCzEEzEDxEDlDPrDOjDEXEVOTyB1BuGRqCH+CHiDC+CAuFDuFDsFD6QF6QA6QAoFCoFAoFC0CA4CJyCMiBEqBGYaaaEqBGgBY+EFmFIgFO4KI6KA6K' },
  },
};
