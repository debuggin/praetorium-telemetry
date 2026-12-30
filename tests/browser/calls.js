// Who calls whom in the invented shop, and what a store answers when it is asked for that.
const MS = 1_000_000
const call = (caller, called, n, failed = 0) => ({ caller, called, n, failed, middle: 120 * MS, slow: 900 * MS })
/** A circle, one that calls itself, and one whose calls all fail. */
export const CALLS = [call('shop.web', 'shop.checkout', 400, 12), call('shop.web', 'shop.stock', 9000), call('shop.checkout', 'shop.stock', 380), call('shop.checkout', 'shop.payments', 400, 12),
  call('shop.payments', 'shop.checkout', 3), call('shop.stock', 'shop.stock', 25), call('nightly.import', 'shop.stock', 2, 2)]
/** What sends nothing itself; it is told only when the store has the columns that name it. */
const NAMED = [['shop.stock', 'postgresql', 'database', null, 700, 0], ['shop.payments', 'bank.example:443', '', null, 400, 12], ['shop.web', 'checkout.example:80', '', 'shop.checkout', 400, 12], ['shop.web', 'checkout.example:80', '', null, 5, 5]]
  .map(([caller, target, is, called, n, failed]) => ({ ...call(caller, called, n, failed), target, is }))
const from = (id) => [{ id, at: '1767000000000000000' }]

export const answers = {
  calls: () => CALLS.map((one) => ({ ...one })),
  calls_named: () => NAMED,
  call_traces: ({ failed }) => [...from('checkout'), ...(failed ? [] : from('one'))],
  named_traces: () => from('checkout'),
}
