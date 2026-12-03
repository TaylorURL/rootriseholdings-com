import { useEffect, useMemo, useRef, useState } from 'react'
import { createChart } from 'lightweight-charts'
import { useTheme } from '../../context/themes/ThemeContext'
import { chartOptions, resolveTokens } from '../../utils/charts/LWCThemeUtility'
import { followChartWidth } from '../../utils/charts/ChartWidthUtility'
import { cn } from '../../utils/styles/ClassNameUtility'
import { formatCt } from '../../utils/time/DeskTimeUtility.js'

/**
 * The price chart, drawn by a canvas chart engine, which gives pan, pinch-zoom, crosshair and
 * axis scaling that behave like other trading apps. Structure levels are drawn as price lines.
 *
 * @param {object} props
 * @param {Array<{time:number,open:number,high:number,low:number,close:number,volume:number}>} props.candles
 * @param {object} [props.analysis] - analyzeStructure output for the same series
 * @param {number} [props.height=360]
 * @param {number} [props.decimals=2]
 * @param {boolean} [props.volume=true] - draw the volume histogram under the price
 * @param {string} [props.className]
 */
export default function CandleChart({
  candles,
  analysis,
  height = 360,
  decimals = 2,
  volume = true,
  className,
}) {
  const holder = useRef(null)
  const chartRef = useRef(null)
  const priceRef = useRef(null)
  const volumeRef = useRef(null)
  const linesRef = useRef([])
  const { theme } = useTheme()
  const [readout, setReadout] = useState(null)

  const series = useMemo(() => {
    const rows = (candles ?? [])
      .filter((candle) => candle && Number.isFinite(candle.time))
      // The engine needs ascending, unique times; a folded 4H series can repeat one.
      .sort((a, b) => a.time - b.time)
    const bars = []
    const volumes = []
    let last = null
    for (const candle of rows) {
      const time = Math.floor(candle.time / 1000)
      if (time === last) continue
      last = time
      bars.push({
        time,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      })
      volumes.push({ time, value: candle.volume ?? 0, rising: candle.close >= candle.open })
    }
    return { bars, volumes }
  }, [candles])

  // Built once and then fed, so the reader's pan and zoom survive each refresh.
  useEffect(() => {
    const element = holder.current
    if (!element) return undefined

    const tokens = resolveTokens(element)
    const chart = createChart(element, {
      ...chartOptions(tokens),
      height,
      autoSize: false,
    })
    chartRef.current = chart

    priceRef.current = chart.addCandlestickSeries({
      upColor: tokens['--ds-positive'],
      downColor: 'transparent',
      borderUpColor: tokens['--ds-positive'],
      borderDownColor: tokens['--ds-danger'],
      wickUpColor: tokens['--ds-positive'],
      wickDownColor: tokens['--ds-danger'],
      priceFormat: { type: 'price', precision: decimals, minMove: 10 ** -decimals },
    })

    if (volume) {
      volumeRef.current = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        lastValueVisible: false,
        priceLineVisible: false,
      })
      // Volume takes the bottom quarter of the pane, under the price.
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.78, bottom: 0 },
        visible: false,
      })
    }

    // Width comes from the window, not the column, so resizing the canvas cannot loop.
    const stopWidth = followChartWidth(element, (width) => chart.applyOptions({ width }))

    chart.subscribeCrosshairMove((param) => {
      const bar = param?.seriesData?.get(priceRef.current)
      if (!bar || param.point == null) {
        setReadout(null)
        return
      }
      setReadout({ ...bar, time: param.time })
    })

    return () => {
      stopWidth()
      chart.remove()
      chartRef.current = null
      priceRef.current = null
      volumeRef.current = null
      linesRef.current = []
    }
    // Created once per mount; height, precision and volume are applied in later effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    chartRef.current?.applyOptions({ height })
  }, [height])

  // A theme change repaints instead of rebuilding, so the scroll position is kept.
  useEffect(() => {
    const chart = chartRef.current
    const element = holder.current
    if (!chart || !element) return
    const tokens = resolveTokens(element)
    chart.applyOptions(chartOptions(tokens))
    priceRef.current?.applyOptions({
      upColor: tokens['--ds-positive'],
      downColor: 'transparent',
      borderUpColor: tokens['--ds-positive'],
      borderDownColor: tokens['--ds-danger'],
      wickUpColor: tokens['--ds-positive'],
      wickDownColor: tokens['--ds-danger'],
    })
  }, [theme])

  useEffect(() => {
    const price = priceRef.current
    if (!price || !series.bars.length) return
    price.setData(series.bars)
    if (volumeRef.current) {
      const tokens = resolveTokens(holder.current)
      volumeRef.current.setData(
        series.volumes.map((bar) => ({
          time: bar.time,
          value: bar.value,
          color: `${bar.rising ? tokens['--ds-positive'] : tokens['--ds-danger']}33`,
        }))
      )
    }
  }, [series])

  // Levels are cleared and redrawn together, so a level that moved or vanished never lingers.
  useEffect(() => {
    const price = priceRef.current
    if (!price) return
    for (const line of linesRef.current) price.removePriceLine(line)
    linesRef.current = []
    if (!analysis) return

    const tokens = resolveTokens(holder.current)
    const draw = (value, title, color, style = 2) => {
      if (value == null || !Number.isFinite(value)) return
      linesRef.current.push(
        price.createPriceLine({
          price: value,
          color,
          lineWidth: 1,
          lineStyle: style,
          axisLabelVisible: true,
          title,
        })
      )
    }

    draw(analysis.swings?.lastHigh, 'Swing High', tokens['--ds-text-faint'])
    draw(analysis.swings?.lastLow, 'Swing Low', tokens['--ds-text-faint'])
    draw(analysis.oteZone?.from, 'OTE 62%', tokens['--ds-accent-bright'], 1)
    draw(analysis.oteZone?.to, 'OTE 79%', tokens['--ds-accent-bright'], 1)
  }, [analysis])

  const fmt = (value) =>
    value?.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })

  return (
    <div className={cn('relative w-full', className)}>
      <div ref={holder} style={{ height }} className="w-full" />
      {readout ? (
        <div className="bg-surface/90 pointer-events-none absolute left-2 top-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-sm px-2 py-1 text-xs tabular-nums shadow-[0_0_0_1px_var(--ds-border)] backdrop-blur-sm">
          <span className="text-text-faint">
            {formatCt(readout.time * 1000, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          <span className="text-text-faint">
            O <span className="text-text">{fmt(readout.open)}</span>
          </span>
          <span className="text-text-faint">
            H <span className="text-text">{fmt(readout.high)}</span>
          </span>
          <span className="text-text-faint">
            L <span className="text-text">{fmt(readout.low)}</span>
          </span>
          <span className="text-text-faint">
            C{' '}
            <span className={readout.close >= readout.open ? 'text-positive' : 'text-danger'}>
              {fmt(readout.close)}
            </span>
          </span>
        </div>
      ) : null}
    </div>
  )
}
