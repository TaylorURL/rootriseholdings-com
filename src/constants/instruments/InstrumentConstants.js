/**
 * `swept` marks what the sweep publishes calls on. Each swept instrument costs three feed reads
 * every two minutes, so add one only on purpose.
 */

/** What each currency code is called in an instrument's long name. */
const CURRENCY_NAMES = {
  AUD: 'Australian dollar',
  CAD: 'Canadian dollar',
  CHF: 'Swiss franc',
  EUR: 'Euro',
  GBP: 'British pound',
  JPY: 'Japanese yen',
  NZD: 'New Zealand dollar',
  USD: 'US dollar',
}

/** What the book carries beyond the playbook's four, stated once. */
const BOOK_NOTE = 'Priced and journalled on the desk. Calls publish on the primaries only.'

/**
 * One FX pair in the desk's shape. Yen pairs tick in hundredths, the rest in
 * hundred-thousandths: the precision each pair trades in.
 *
 * @param {string} symbol - six-letter pair, e.g. EURJPY
 * @param {object} [posture] - the fields the playbook sets differently
 */
function fxPair(symbol, posture = {}) {
  const base = symbol.slice(0, 3)
  const quote = symbol.slice(3)
  return {
    symbol,
    displaySymbol: `${base}/${quote}`,
    name: `${CURRENCY_NAMES[base]} / ${CURRENCY_NAMES[quote]}`,
    category: 'FX',
    primaryTimeframe: '1H',
    biasTimeframes: ['4H', 'Daily'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: false,
    isWatchOnly: false,
    swept: false,
    note: BOOK_NOTE,
    providerSymbol: `${symbol}=X`,
    tickSize: quote === 'JPY' ? 0.001 : 0.00001,
    moveLabel: 'pips',
    ...posture,
  }
}

/** The posture of a pair read for context and never executed. */
const watching = (note) => ({
  primaryTimeframe: 'Watch',
  biasTimeframes: ['Daily'],
  tradeable: false,
  isWatchOnly: true,
  swept: false,
  note,
})

export const INSTRUMENTS = [
  {
    symbol: 'XAUUSD',
    displaySymbol: 'XAU/USD',
    name: 'Gold spot',
    category: 'Commodity',
    primaryTimeframe: '1H',
    biasTimeframes: ['Daily', '4H'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: true,
    isWatchOnly: false,
    swept: true,
    note: 'Only trade in the direction of the higher-timeframe (Daily / 4H) bias.',
    providerSymbol: 'GC=F', // spot XAU_USD when keyed; the COMEX future rebased onto spot otherwise
    tickSize: 0.01,
    moveLabel: 'pts',
  },
  {
    symbol: 'NAS100',
    displaySymbol: 'NAS100',
    name: 'Nasdaq 100 index',
    category: 'Index',
    primaryTimeframe: '15m',
    biasTimeframes: ['1H', '4H'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: true,
    isWatchOnly: false,
    swept: true,
    note: 'Intraday 15m execution; bias confirmed off 1H/4H structure.',
    providerSymbol: '^NDX', // Nasdaq 100 index
    tickSize: 0.1,
    moveLabel: 'pts',
  },
  {
    symbol: 'US30',
    displaySymbol: 'US30',
    name: 'Dow Jones 30 index',
    category: 'Index',
    primaryTimeframe: '1H',
    biasTimeframes: ['4H', 'Daily'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: true,
    isWatchOnly: false,
    swept: true,
    note: '1H execution. Cleaner structure than the other indices intraday.',
    providerSymbol: '^DJI', // Dow Jones Industrial Average
    tickSize: 1,
    moveLabel: 'pts',
  },
  {
    symbol: 'SP500',
    displaySymbol: 'SP500',
    name: 'S&P 500 index',
    category: 'Index',
    primaryTimeframe: '15m',
    biasTimeframes: ['1H', '4H'],
    sideConstraint: 'SHORT',
    tradeable: true,
    isPrimary: true,
    isWatchOnly: false,
    swept: true,
    note: 'Shorts only. The playbook never longs this index.',
    providerSymbol: '^GSPC', // S&P 500 index
    tickSize: 0.1,
    moveLabel: 'pts',
  },

  fxPair('EURUSD', { swept: true }),
  fxPair('GBPUSD', { swept: true }),
  fxPair('AUDUSD', { swept: true }),
  fxPair('NZDUSD', watching('Monitor only. A risk-sentiment proxy.')),
  // JPY=X is the feed's own name for dollar-yen, and both fallback venues answer to it.
  fxPair('USDJPY', {
    ...watching('Monitor only. Corroborates the dollar index and is never executed.'),
    providerSymbol: 'JPY=X',
  }),
  fxPair('USDCAD', { swept: true }),
  fxPair('USDCHF', { swept: true }),

  fxPair('AUDCAD'),
  fxPair('AUDCHF'),
  fxPair('AUDJPY'),
  fxPair('AUDNZD'),
  fxPair('CADCHF'),
  fxPair('CADJPY'),
  fxPair('CHFJPY'),
  fxPair('EURAUD'),
  fxPair('EURCAD'),
  fxPair('EURGBP'),
  fxPair('EURJPY'),
  fxPair('EURNZD'),
  fxPair('GBPAUD'),
  fxPair('GBPCAD'),
  fxPair('GBPCHF'),
  fxPair('GBPJPY'),
  fxPair('GBPNZD'),
  fxPair('NZDCAD'),
  fxPair('NZDCHF'),
  fxPair('NZDJPY', watching('Monitor only. A composite risk barometer.')),

  {
    symbol: 'XAGUSD',
    displaySymbol: 'XAG/USD',
    name: 'Silver spot',
    category: 'Commodity',
    primaryTimeframe: '1H',
    biasTimeframes: ['4H', 'Daily'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: false,
    isWatchOnly: false,
    swept: false,
    note: BOOK_NOTE,
    providerSymbol: 'SI=F', // spot XAG_USD when keyed; the COMEX future rebased onto spot otherwise
    tickSize: 0.001,
    moveLabel: 'pts',
  },
  {
    symbol: 'USOIL',
    displaySymbol: 'USOIL',
    name: 'Crude oil WTI',
    category: 'Commodity',
    primaryTimeframe: '1H',
    biasTimeframes: ['4H', 'Daily'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: false,
    isWatchOnly: false,
    swept: false,
    note: BOOK_NOTE,
    providerSymbol: 'CL=F', // WTI front month, which is what a CFD on it tracks
    tickSize: 0.001,
    moveLabel: 'pts',
  },
  {
    symbol: 'BTCUSD',
    displaySymbol: 'BTC/USD',
    name: 'Bitcoin',
    category: 'Crypto',
    primaryTimeframe: '1H',
    biasTimeframes: ['4H', 'Daily'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: false,
    isWatchOnly: false,
    swept: false,
    note: BOOK_NOTE,
    providerSymbol: 'BTC-USD', // the dollar pair; a tether quote tracks it within its own peg
    tickSize: 0.01,
    moveLabel: 'pts',
  },
  {
    symbol: 'XRPUSD',
    displaySymbol: 'XRP/USD',
    name: 'Ripple',
    category: 'Crypto',
    primaryTimeframe: '1H',
    biasTimeframes: ['4H', 'Daily'],
    sideConstraint: null,
    tradeable: true,
    isPrimary: false,
    isWatchOnly: false,
    swept: false,
    note: BOOK_NOTE,
    providerSymbol: 'XRP-USD', // the dollar pair; a tether quote tracks it within its own peg
    tickSize: 0.0001,
    moveLabel: 'pts',
  },
]

export const INSTRUMENT_META = INSTRUMENTS.reduce((map, entry) => {
  map[entry.symbol] = entry
  return map
}, {})

/** The playbook's own instruments: what the marketing pages and briefing show. */
export const PRIMARY_INSTRUMENTS = INSTRUMENTS.filter((entry) => entry.isPrimary)

/** What a sweep reads, and what a published call can be about. */
export const SWEPT_INSTRUMENTS = INSTRUMENTS.filter(
  (entry) => entry.swept && entry.tradeable && !entry.isWatchOnly
)

export const TRADED_INSTRUMENTS = INSTRUMENTS.filter((entry) => entry.tradeable)

export const WATCH_ONLY_INSTRUMENTS = INSTRUMENTS.filter((entry) => entry.isWatchOnly)

/** The classes the markets screen filters on, in the order it shows them. */
export const INSTRUMENT_CATEGORIES = ['FX', 'Commodity', 'Index', 'Crypto']
