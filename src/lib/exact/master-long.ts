// Made from the 3D model, not by hand (AGENTS.md, "Exact frames"): the walk-around frames of the Renault Master, 6.2 m.
import { FRAMES as SHORT } from './master';
import type { Drawn } from './types';

export const FRAMES: Drawn = {
  gap: 2.23, sections: [[0, 2.23], [2.23, 3.655], [3.515, 4.941], [4.767, 6.226]],
  frames: {
    front: SHORT.frames.front,
    fl: SHORT.frames.fl,
    'left-0': SHORT.frames['left-0'],
    'left-cover': SHORT.frames['left-cover'],
    'left-glass': SHORT.frames['left-glass'],
    'left-1': { land: false, dist: 1.56, eye: [2.943, 1.45, 2.566], fwd: [0.00106, -0.06827, -0.99767], du: 0.0005, dv: -0.0009, lines: 'body!8I4NLWJODYF0BK4BE0BGkDGiDGkDU6JO4JK6JoBypBtB0pBhEspBtBwO5BuOhCsOPgD7BsHoBuCSMMGYEwBI2BJyBAkDDmDAmDD2KF2KH4KFyrBXyrBhByrBnB6FH8FF6FHuCD8CKuCVQFIHOJuB3CXxKA3DA9MA/MA9MAtvBArvBArvBA7FA7FA5FAjDS/FpBxCRJLHTFxDX/DUzDCtHIvHGvHGrmBiBrmBcrmBYvKGtKIvKGnDAlDCnDCxBC1BHxBIXENIVM|slide:q0FsJ4HyrCiCisC5D8rC' },
    'left-2': { land: false, dist: 1.58, eye: [4.228, 1.45, 2.583], fwd: [-0.0004, -0.05518, -0.99848], du: -0.0001, dv: 0.0014, lines: 'body!/RqQJOHMFQT4CMkDA4CAkGAkGAkGAovBAovBAovBAgMA+LA+LA2DXkMuByC6CqBgJduDD2JJ2JJ0JJieZgeXieXiGFiGHkGF2EFsHWiEnC0EvCCtFiBxEU3Ca3CgB1C4B3EqCvEgDhEkHxJwK7FuL3C4BP6BN6BJ2BJ4BCwBbsBzCV5PAhEA1kBA1kBA1kBApJAnJAnJA1DO5FVtDFVHLLTxCjB/Fe/CEzFKzFK1FK3uBsC3uB2B5uBe3KG5KG3KE3EC9OVtD+B|wheels!+tGuvIUhDNtDAlDAnGAlGAnGAjKAlKAjKAzEQhGXtE5F9DnLDxG0BtGyB7FyDrE+E9G6H1CqLwCkKiBuEgCkEkCgEqG6LiJqJ0N0CgEW6EQ8DrB|slide*652,230,,:wnBsOKCKAKClDgrCgBmrCgF+qC' },
    'left-3': { land: false, dist: 1.84, eye: [5.491, 1.45, 2.849], fwd: [-0.02932, -0.0946, -0.99508], du: 0.0002, dv: 0.0007, lines: 'body!/RySvB0CW0RAoEAqoBAqoBAsoBAmKAmKAoKA+CA+CAgDA0BF6BK2BEUGKKQwCmBwDV4CCyEA0EAyED0EAgQUoD5BwD9BC5DOxDIzBMzBMxBsDpNqHxL6N9D2EtBgFL+EIyDG6DKuDiB8KuDoKoLmF8JoCoEO2G+D+CgEgD0LOmFMiEK2JgBsDzByD3B+B3DS5Da7EvB/EV5EV9EJ/EJ9EH/DQhEE/DKnHGpHCnHIrbtBtb/CnblB9JZnMtDpJlBlDjC/CtCtC7D3DhF/BnFP3DL9DL3DA7DA9DQ7DKnHQnHSnHQ/VyB/VwBhWsBrJSrJSrJSzCEtFLhCiB|taillights:6+EsyDFDFJHFxBV9CoCbkBfsBX4BRyBlByDZ6DZ2D/BoJtBuJZwJLqDfoEuBmD8CoB6Hf4C1B|bumper_rear*2544,2132,,:ywEsrF3C6GhC8H1GkEfSjBKfQZ8BEiCtB0BpD8D/GTjB4F|wheels!uqBwxGAqH0CuHgFwFuO8PsapDoJ3T+CpGKnHZ5GvCxUvWpMpSuKnF+C5DwEhDiFhDkFlC0FAiG' },
    rl: { land: false, dist: 1.59, eye: [7.499, 1.45, 1.748], fwd: [-0.75551, -0.04588, -0.65352], du: -0.0004, dv: -0.0013, lines: 'body!3So3DAsMAsMCsMAyCR6Ie6Be4BwD+ByBsBkD0C8C6CgD2CwCoCgE0DyDpC+ElDnE1KiFrFmBpBkBN0BQ0CY+BiCqBqC8BuDa2EmB4DoCuHoCuHoCwHkB0Dc+DuByDkB8CkC2C6ByCyDmFmDqFsG8B4CY8CC6CRoCNiCZmCX6BR6BN4BV2E3ByEpCyEjC+K9E8KlF4KrFyJ5EwJ/EuJlFqErC6ElC+D/C2BpByBzBiB7BwClEnB9ETzERlEPtEDnEDtEMtECtEE3GD1GJ3GbpUxClUpE7TtB5Gd3HrEzF5D5EnF9ClFhDvMpHpN5F5NnE1HrC5H7B9HtBjDRlDXlDAzCC3CQvCgBvIsDrGuHzGiG3GoG7GkG9GiG9I6HhJyHnJuHxBmB/GgFRmBd+BQgGAsCA+JAgKA+J|taillights!6gC29FqBrDdnIF9DLzMNxMNzMFzDMvHvBhDrDtBtFOnCmDlB0BVoCP+Bf6EPgFR+EnB+LViMEiMAwBP4DYmBSewBSgBMyE2BoGQsEtC|bumper_rear*1031,3038,,:qvB48FjBqExBsH5CuDlC0C9CgCrCwC|bumper_rear:6oF+zF9D2DhFgB1EqC/FgD7FkDhG8C3MiGhNwFnN8EjEwBhEuBjEsB7BS7Bc9BKvBI1BHrBXnBTjBhBVlBRhBHlBNjBVlCXhCXjC9BtFpCpFnCpF|wheels:4Y8xFrDmBzDWjCkDhG6I6E2nBgLmDyFyBgIlF0E1C|doors_rear<:ymEshBCEECCEUk2BWk2BWk2B|doors_rear>:8hEkfY43BW23BW43B' },
    rear: { ...SHORT.frames.rear, eye: [8.291, 1.45, 0] },
  },
};
