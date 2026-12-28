// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the Mercedes-Benz Sprinter, 7.0 m.
import { FRAMES as SHORT } from './sprinter-rwd';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.345, sections: [[0, 2.345], [2.345, 3.987], [3.847, 5.786], [5.349, 6.99]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.79, eye: [3.166, 1.45, 2.752], fwd: [-0.00101, -0.03443, -0.99941], du: 0, dv: 0.0015, lines: 'body!wQkQfwCG6HFkDPoLTqLVoLnCyoBlDwoBjEuoBjB+KnB+KpB+KNuDNuDPuDH4BN8BA6BAaGQMWUMMIWEyBK0BHyBCiDAkDCiDCwKGwKEwKCmqBOkqBDmqBTyHD0HFyHF0CDiESqChBMTGNCXK9BFjCA9BAzDAzDAxDA5LA5LA5LA9uBA9uBA9uBAnGAnGAlGD3COlDTzCFRHLJPlClBjIQ9CDlNFjNFjNA7jBD7jBQ5jBiBhGGhGGhGIxDExERpDwB|slide:i9E8MDHFFDHgUypCgEosClNmrCFHHHHH' },
    'left-2': { land: false, dist: 2.11, eye: [4.816, 1.45, 3.08], fwd: [0.00363, -0.07488, -0.99719], du: 0, dv: 0.0006, lines: 'body!/RiStByCUwJAuDAsKAuKAuKAslBAslBAslBA4GA6GA6GAiDVqGqB0CQIKGSE4CSmDP6CDkGDmGAmGDsSFuSDsSA+FA+FA8FAmDCqDGkDJ2BH4BPuBfwDpCMtEiB3D+DpN0FlLkOtEiEnBkELmEN0CH0CN2CC4NSmM8GmE0Nc+CQgDKgDI8CXwDwB0CauBsBe0BOgEkBuFfkEHoCF2CImCVOHIHMHsB3CV7EAhDA1EAzEAzEArnBArnBApnBAvKAvKAtKAxDUlJtB5CzCxBlJMtDFnDFlDRnDF9JJ/JQ/JC/uBQhvBGhvBAtGDrGArGAxCA/CPvCOTCJGPI|wheels!2pDmnGC+SqMwP8ThB0HNqHtDoFzFkEtE6C1FahGkBpI3CjIjFvGnEpFhFzEvGrCzS3GtT6NA0T|slide:+H4RgKs/BsCwgC1F+/BFCFCFC' },
    'left-3': { land: false, dist: 1.7, eye: [6.163, 1.45, 2.69], fwd: [-0.0226, -0.02963, -0.99931], du: 0, dv: -0.0007, lines: 'body!/R+LJMHKFORiCM0CAmCAoFDoFAoFAinBAinBAknBA6IA8IA6IC2DRoFUyDGgBKQWYwCasC5BqCdyFpCmGnB+Ff8ItBmKesIoDuPgGmHkOwCyPS8DV+EiD8CkBiBwBUwBKoCOsCJoCAiEDiEDkEAoWNoWXmWhBkEHiEJiEH+BFqCK6BbkE5BW1FQ9DQ1EG3EI1EQpJMpJEpJYznB1CznB/FlnBhB3GlB3GnB3GhB1FbzFtCpF9BnExD3D5DzC9EvDpFhB5FjBpCPpCVpCLhDNjDDjDHzFL1FJ1FJvNTtNNvNFjXHhXQjXmB3CE5JA5Bc|taillights:2xFqkELZHZXPnCvBhNDxCmBtBqDW0JAiEF0HH0HN0HJqEzBuNsBkDiDqBkPHqDb|bumper_rear*2856,3069,,:o9E8+FJ6EX6EL6ELoEAoEFoEJ0GJ4GG0G|wheels!3S28GA8HA8HA8HAiDV+EkB6C6BmE8G6EgEgCgP2H6SjE+K5M2DrEwCnFkCpF2BlEuBrESxE8C/WtU9S1WmEjHqBhG2D1FsElDuC3GoFjB6DXwCOgDA0C' },
    rl: { land: false, dist: 1.67, eye: [8.331, 1.45, 1.815], fwd: [-0.75056, -0.04413, -0.65933], du: 0, dv: -0.0009, lines: 'body!3Si6DAsLAsLAsLAyCPkHagCa8ByCmBwBoBwCgCyDsDwD3BiFvClD5LyFf2BJ8BoBiBkB4D8DkDySgBgGOyCE6CcwCqCyGmMqJyF2EwFwE0FuE4FmEoC0BqCmC2CW4CY8CT0CbuCZqClBqCjB0D1B0D1B0D3B4M9FyMlGwMtGsIrEsItEqIzEuD9BqE7BgDvCwBpBkB1BW9B+BxFJvGI5FW/PFhQhB/PjB3QhC3Q/CxQpB5GT7HhE7FxBnChC9BrCtB9DrCxE3BlE/BpI9DrI5DtI3D1HvD3HrD3HrD9D3B9DhChEpB1CZ9CH3CKhIe5G2E1GoEjM4H1LyI9KsJrD8CpD8CpDgD7B4B5B8BhCyBzCmC7LiIfkCd+BQyHDyCA+LAgMA+L|taillights!iyB++DNUJQFWXqECyEJsERoKJqKCoKA6CN8FauCS0BoBasBe4EoD4IoCkFxDwB1DV1ED9DHnNfnN1BlNH5BD7DfvBhBzB5KxCnCFjBDdCfO|bumper_rear*1107,3037,,:yyB46FP6EzB2EJ6EH6EmB6EH4EHqElBmESqE|bumper_rear:omFm0FhCsBlCsBrCahCYjCMhCY7BU5Bc5Ba7NuG9NmG/NkGhE4BjE4BjE4BjCclCkBnCU/DiBlFe3DtCvBfhBtBVzBbpCGrCNtCVxEdzEbxE|wheels:6IyjF3Ce9CqBxBwCtEsHwC4gB6ImDqEyBgH3D2D/B|doors_rear:k7DshB0G41B8Cm2BhBk2B' },
    rear: { ...SHORT.frames.rear, eye: [9.067, 1.45, 0] },
  },
};
