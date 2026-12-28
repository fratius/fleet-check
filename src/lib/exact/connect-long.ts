// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long Ford Transit Connect.
import { FRAMES as SHORT } from './connect';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.496, sections: [[0, 2.496], [2.436, 4.864]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: true, dist: 2, eye: [3.643, 1.45, 2.936], fwd: [-0.03446, -0.22955, -0.97269], du: -0.0008, dv: -0.0003, lines: 'body!0iBoUzB2ChB2JR0D7EohBM8hBwFkhBQgDU0GuBsC8BWqCPgCDoDDqDDqDD8OH8OF8ODmEAkKeiD1CwCnCPvDW/CwCjLwGxKqLxDmOrE2VkFkFwPW+BMgCGiCG6CZiDiCsCkBqB2BU2BI4BG8BH4BDmDFoDFmDF+EH8EJ+EJsCFwCCsCLeHcJcRwG3D9GlG1BrEfxCA1CE1CCxCFxCIxCGxCQxCKzCUxEOzEI1EgB3PZ7PzCzPb7EL9F/ChEnB5B1BrB/BdzCnB5CR3CX5BP1BT5BLzHvBzIR3HZ7nB3DjoBX9nBqC9EI9EK9EMnCG1CFjCc|taillights:m2GybxCgImCoLQuIQyJG0JLyJDgDFgDHgDF4BL8BK4BGsBSoBYkBoCe4CFsCT|bumper_rear*3583,1491,,:43GkmDpC6CtC4CjDgC5DuC5EiBpEuBpHsChHyCvGkE|wheels!m9D2vEA0F0BoFsDyEmOkT0hBtIS9YE3ExBxElCjErCvEnD/DpE3CrM5HjS+D9GoNlCmEZ2EA2E|slide:khE2RrMwgBiQ6gBvDihB' },
    rl: { land: true, dist: 1.53, eye: [5.725, 1.45, 2.037], fwd: [-0.68642, -0.23567, -0.68796], du: 0.0004, dv: 0.0004, lines: 'body!qiB0tCA4LqB2LyCuLM2BG0CmBsBqBsB+QmImCK0BI2BLmBnBqEzEtGvKoIzEkCnByCDqCYkHkCkHkLmDuG+B4DwB+DiBiEgBwDG8DiCiDkD0E6K0EoF0CqF0CqFwCuFsCsCiBwCuByCK+BG+BL4Bb0DzBqD1CoDlC2HhFyHnFuHrFsHrFmHvFiH1F4CnC4DlC4BlD2C3ExFjDpBlE1B1FoC1IU9FwBpPLvPnCnPV5ELzFpD7DpD9D7FnBzE3BhEzBlE1BnEjB/CXlDPhDPnGfpGbnGTtf9C3fmC3egH7CUjMwCzByBlBkBTsDPyBhEiOjCyOAyO|taillights!gjEuxDkC0BuDS0CAsDDmDpBsBpDgBnCFtCErCI7HrB5HT5HV/HN/HF/HF1EA1EC1EE/F2BtNpF7DhCYpBgCXiCV+BFmCLiCVkETkERkErCqStBuSNuSFwDAwDDwDAwBJuBKsB|bumper_rear*2290,1838,,:wjE6xD1CyDlEwDvEatDUxDJtDKlDKjDalDU9BOhCI9BS|bumper_rear:+xGivDvDkDzE6B/DuC1E8CtEoD3E4CxIiF/IsEpJyDlCavCqBpCMjBExBDbXjBbX9BJpBT9COlDJ9CP7EhB7ER9E|wheels:83C2yDxEuBhFgBjD+DrI8K0K2foNwD0De0DpBmD1ByF9C+BzByDpF|doors_rear<:u8FiY0EwgBkB+gBtC4gB|slide:oyCyTvRod8I+b3Dqf|doors_rear>:yuFqUsFqkB2B6kBlC0kB' },
    rear: { ...SHORT.frames.rear, eye: [6.651, 1.45, 0] },
  },
};
