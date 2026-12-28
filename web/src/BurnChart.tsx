import { useEffect, useRef } from 'react'
import { AreaSeries, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts'
import { fmt } from './lib'

/** Tokens burned so far, one point per flywheel run. */
export default function BurnChart({ points }: { points: [number, number][] }) {
  const box = useRef<HTMLDivElement>(null), refs = useRef<{ c: IChartApi; s: ISeriesApi<'Area'> }>(null), seen = useRef(0)
  useEffect(() => {
    const c = createChart(box.current!, { autoSize: true, layout: { background: { color: 'transparent' }, fontFamily: 'Spline Sans Mono' }, timeScale: { timeVisible: true, borderVisible: false }, rightPriceScale: { borderVisible: false }, handleScroll: false, handleScale: false })
    const s = c.addSeries(AreaSeries, { lineWidth: 3, lineType: 1, priceLineVisible: false, priceFormat: { type: 'custom', formatter: (p: number) => fmt(p), minMove: 1 } })
    const paint = () => {
      const st = getComputedStyle(document.documentElement), g = (n: string) => st.getPropertyValue(n).trim()
      c.applyOptions({ layout: { textColor: g('--mute') }, grid: { vertLines: { visible: false }, horzLines: { color: g('--line') } } })
      s.applyOptions({ lineColor: g('--hot'), topColor: g('--hot') + '44', bottomColor: g('--hot') + '08' })
    }
    paint()
    const o = new MutationObserver(paint); o.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    refs.current = { c, s }
    return () => { o.disconnect(); c.remove(); refs.current = null; seen.current = 0 }
  }, [])
  useEffect(() => {
    if (!refs.current) return
    // The chart wants strictly rising times, so runs in the same second share a point.
    refs.current.s.setData([...new Map(points)].map(([time, value]) => ({ time: time as UTCTimestamp, value })))
    if (seen.current !== points.length) { seen.current = points.length; refs.current.c.timeScale().fitContent() }
  }, [points])
  return <div className="burn-box" ref={box} />
}
