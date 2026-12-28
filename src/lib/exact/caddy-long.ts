// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the long VW Caddy.
import { FRAMES as SHORT } from './caddy';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.481, sections: [[0, 2.481], [2.421, 4.848]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: true, dist: 2, eye: [3.627, 1.45, 2.935], fwd: [-0.03439, -0.23003, -0.97258], du: -0.0008, dv: -0.0002, lines: 'body!0iB0UvBuCTwGRiDnFkhBD4hBkFkhBSwDiByJyB2C+BWqCPiCDqDDoDDqDA6OJ6OF8OAmEAkKgBiD1C0CpCRxDWjDsC7KwGpK+KzDmO1EgW+EoF0PU+BOiCGiCI8CbmDkCqCmBsB4BU4BG8DQgFZ+DFsFJsFJsFJmDF8DO+CtBkE/BN1DjCtDrBlCzBhCXvCZ7CM/CE7CIzIyBxISzIiBrQbvQ1CjQV7DLtE1BzDvBpDvCrCrDrBvCdzCRxCV1BP1BT3BLlDVpDHnDNjGXhGTjGTrmBrDzmBNtmBuClFKlFMlFOlCGvCH/Ba|taillights:o2GubrC6H6B6IQ+HQkIIiIDiIA4EF4EJ4EFuCR2CMsCGuBSsBamBoCe2CFsCT|bumper_rear*3585,1488,,:83GgmDrC6CrC6CjDgCxDqCvEgB/DqBxHwCzHuC5GoE|wheels!m9D0vEA2F2BsFuDyEqO4SqhBnIW3YE5ExBzEnCnEpCpE/C5DhE1CnMjIlSwDnHiNrCqEd+EA8E|slide*2039,279,,:6gEuREECCECtM0gBoQ+gBzDmhB' },
    rl: { land: true, dist: 1.53, eye: [5.709, 1.45, 2.038], fwd: [-0.68619, -0.23569, -0.68818], du: 0.0004, dv: 0.0004, lines: 'body!qiB0tCA4LsB2LyCsLM4BG0CmBqBqBuB+QoIkCI0BI2BLmBpBqEzErGtKiIxEkCnBwCDqCWkHkCiH8KoDqGiC+DyBmEmBoEesDE6DgCgDkD2E6K0EoFyCqF0CuFyCuFsCqCgBwCwBwCI4BG6BJ0BXwDvBoDzCkDjC+HjF6HrF0HxFwHtFsH1FoH5FyCjC0DlC0B/CyC1ErFlDpBjE1BzFoC1IU7FyBtPNzPpCrPX5EJxFpD5DrD9D9FnBzE5BjExBnE1BnEjBvIjC/Jf1Ibvf/C9foC5eoH7CUjMyCzBwBlBiBTsDPwBhEgOlCwOAyO|taillights!gjEwxDkCyBuDS2CAqDAmDrBuBpDenCDrCCtCI3HpBzHT1HV7HN9HH7HD5EA5EC5EChG2BzNnF/DhCYpBgCXiCVgCFoCLiCVkETkERkErCoStBuSPsSFwDDuDAuDAwBJwBKwB|bumper_rear*2291,1839,,:wjE6xDxG6I9FlBvJgB9ESlFe1EyB|bumper_rear:+xGkvDxDkDxE4B/DuC1E6CtEqD3E4CrI+E3IoEhJyDrCczCqBtCQjBGzBDdVjBbX5BLpBX9CQrDJ/CP7EhB5EP7E|wheels:43C4yDvEsB/EiBjD+DrI6K2K4foNuDyDe0DpBmD1ByF7C+BxBwDtF|doors_rear<:u8FiYyEwgBmB+gBtC4gB|slide:syC0T5RqdmJ6b/Dsf|doors_rear>:yuFqUsFqkB2B6kBlC0kB' },
    rear: { ...SHORT.frames.rear, eye: [6.638, 1.45, 0] },
  },
};
