// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long VW Transporter T6.
import { FRAMES as SHORT } from './t6';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.263, sections: [[0, 2.263], [2.133, 3.536], [3.036, 5.304]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.68, eye: [2.835, 1.45, 2.624], fwd: [-0.0032, -0.15985, -0.98714], du: 0.0003, dv: -0.0007, lines: 'body!ygByrBbuCUyHCgDAyJFyJLwJf+b1C6bpE0brBsIvBsI1BsIR2CT2CR2CLuBPyBFuBAaEMKYSMMGYEoDQwETsDA+HHgIF+HD2jBR0jBJ2jBA6HA4HC6HA2DAkES2DbgDVsD9BkCpCSRKTGZSnCL1CArCA9EA9EA9EApSApSApSAtUAtUAtUAhEU/OtB1CtCrB/IWnDAhJEhJChJC5hBK5hBM5hBQxGCzGEzGEjDA3ER5CoB' },
    'left-2': { land: true, dist: 2.19, eye: [4.162, 1.45, 3.152], fwd: [-0.03631, -0.18247, -0.98254], du: 0.0012, dv: 0.0002, lines: 'body!3Yw6DZwDQiEA0DAyCPiDUwCGWKQSQ2BsB8CSkCI4CM6CH2CA8EA8EA8EAgZCgZGgZKuFCuFEsFCmDC6DUiDnByE5BC5EgBjESnCYnCiBjCiDjGoFvEmG1CoE5BqEbyELsNfwKqFkF6MY8BUgCO+BW6CLuD6C2BaOeIcCkCEoCNkCFmFNkFPkFR4DNgEXgBpEctD1BrDXpDPjCHpCDlCFlDIlDClDErFAtFFrFNzQvBzQ1CtQd5FVnG7BxFf9CrBjDvC9B3E3DjNDlGPvCHvCPvCFlFJpFIlFChKChKChKE3eK5eQ3eY3JG1JI3JI3EEhFL3EYrCOtDe5B4B3B4BWkHA0CFsKAsKCsKA8DPmGY0DQIeCOOUUM8CGeqCmLF0LtCmLHeF+BZWPOfCRI|taillights:4vG00C9BTrDR1BuB1CoCK2NeoDIcMSQWqCcmDJkCtB|bumper_rear:wwGg/DjM2BlMWhMqC|wheels!w1DyxEAmYkgByJsO7S+C9D6B5EE9EEzEnBrE9BjE9LrZ1kB6HCgd|slide:ogC2RX6qBmB8qBiD4qBECECEC' },
    rl: { land: true, dist: 1.86, eye: [6.238, 1.45, 2.333], fwd: [-0.68908, -0.16549, -0.70554], du: -0.0008, dv: -0.0006, lines: 'body!umBkmBxB6CP4FToDhDwSvB4SG4SA8CPwDe2CkC6BmDewCkBkFqCkFsCiFsCuD0BuD0BuD0B2Bc4BkB8BQyBO4BDsBf2C/BThEK/CQpFuClF6FZsDPyDY+C2B0HoEkG0MoCkIgBwDE+D4BoDkBkC4BwBmCe+G8CuHgCoH4BoDYsDgBsDF6CD6CjB2Cd6OxE6NpHkMzJ6D/CgEjDgCxEoCjFtDvEFjFFtCIvCCrCGlEAlEAlEHpOpBpOrCjObzERhFzBtEfzCtBxChC9B/D5D3HrCnF3B5VtHpX3BzWmEnGmBhG6BjG0B7DgB/DU9De3KyC3KyC3K0CjDYhDYjDY7BOhCI1Be|taillights!4rEw8CzByCzBoTakDoCyBuDA0CIuFQuFRO5GE3BN3BD5BA9BK/BA9BCvGjElBnFhB3CR7Cd1CY|bumper_rear:izG84DrD+ClE+B5DqCpDgClDoCrD+B3G+DhHqDrH2CvCe5CqB5CJpCJf3BzBtBvBDvBSxBG9DKhED9DN/EP1EvB9EfvEdxELxEL|wheels:imDs3DjFgB1FU9D2DhLuKoJqe4NuE4DmB2DbuD1ByH3DgB7B6DnH|doors_rear:y3F2YsGojB0D0jBc6jB|slide:igC8ftE2fvBigBwB+fDEDEFE' },
    rear: { ...SHORT.frames.rear, eye: [7.101, 1.45, 0] },
    door: { land: false, dist: 1.68, eye: [2.835, 1.45, 2.625], fwd: [-0.00272, -0.1597, -0.98716], du: 0.0005, dv: -0.0008, lines: 'body!qzEw8DAgNDiNFiNAwGI2GRwGHwCRsCJuCN8DKkFrCqDdoBrBaxBMpCU1CLrCCxECxEAxEClRGlRElRGpFAnFCnFCzCA5CKzCN1BHzBZjBnB9DvERxZP/G5BpfdrfArfCjFbjSuCxDsB/ByDDiCFmctBqcFocIwDCyDAyDC+BCkCH8BQaGWISWuB4BKuDGoCK8CF+CC+CCiFCiFCkFG+PC+PAgQ' },
  },
};
