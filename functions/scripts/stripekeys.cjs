// Stripe takes at most 10 lookup keys in one prices.list (a list of more is refused: "Array lookup_keys exceeded
// maximum 10 allowed elements"). Deploy's payment step asked for all of them at once and failed on every deploy, which
// kept the setup from before (blind test, 26 Nov 2026, fix plan 6.3). tests/other.test.mjs checks it.

/** The active prices with these lookup keys, asked for 10 keys at a time. */
async function pricesByKeys(stripe, keys) {
  const out = [];
  for (let i = 0; i < keys.length; i += 10) {
    const part = keys.slice(i, i + 10);
    out.push(...(await stripe.prices.list({ lookup_keys: part, active: true, limit: 100 })).data);
  }
  return out;
}

module.exports = { pricesByKeys };
