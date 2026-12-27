import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useTr } from './i18n'

const REST = { x: 210, y: 176 }, GROUND = 392, MAX = 150
/** The hero toy: drag the coin back, let go, see how far it flies. */
export function Slingshot() {
  const tr = useTr()
  const svg = useRef<SVGSVGElement>(null)
  const [pos, setPos] = useState({ x: 92, y: 236 })
  const [mode, setMode] = useState<'idle' | 'drag' | 'fly' | 'down'>('idle')
  const [spin, setSpin] = useState(0)
  const [dist, setDist] = useState<number | null>(null)
  const raf = useRef(0)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  function point(e: PointerEvent) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    const dx = Math.min(20, p.x - REST.x), dy = p.y - REST.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, MAX / l)
    return { x: REST.x + dx * k, y: Math.min(GROUND - 64, REST.y + dy * k) }
  }
  function release(from = pos) {
    let { x, y } = from
    let vx = (REST.x - x) * 0.135, vy = (REST.y - y) * 0.135, a = 0, bounces = 0
    if (Math.hypot(vx, vy) < 2) return setMode('idle')
    setMode('fly'); setDist(null)
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const tick = () => {
      for (let i = 0; i < (still ? 2000 : 1); i++) {
        vy += 0.2; x += vx; y += vy; a += vx * 1.6
        if (y > GROUND - 64) { y = GROUND - 64; vy *= -0.45; vx *= 0.62; bounces++ }
        if (x > 1172) { x = 1172; vx *= -0.4 }
        if (bounces > 5 || Math.abs(vx) < 0.12) {
          setPos({ x, y }); setSpin(a); setMode('down'); setDist(Math.max(0, Math.round((x - REST.x) / 4)))
          return
        }
      }
      setPos({ x, y }); setSpin(a)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  const reload = () => { setPos({ x: 92, y: 236 }); setSpin(0); setMode('idle') }
  const held = mode === 'idle' || mode === 'drag'
  const pouch = held ? pos : { x: REST.x, y: REST.y + 6 }
  return (
    <div className="sling">
      <svg ref={svg} viewBox="0 0 1200 420" role="group" aria-label={tr('Slingshot. Drag the coin back and release it.', '弹弓。向后拖动小猪再松手。')}>
        <line x1="0" x2="1200" y1={GROUND} y2={GROUND} className="ink" strokeWidth="4" />
        {Array.from({ length: 10 }, (_, i) => <g key={i}><line x1={REST.x + (i + 1) * 96} x2={REST.x + (i + 1) * 96} y1={GROUND} y2={GROUND + 9} className="ink" strokeWidth="3" />
          <text x={REST.x + (i + 1) * 96} y={GROUND + 25} className="tick">{(i + 1) * 24}</text></g>)}
        <path d={`M246 150 Q${(246 + pouch.x) / 2} ${(150 + pouch.y) / 2} ${pouch.x} ${pouch.y}`} className="band" />
        {['wood-o', 'wood'].map((k) => <path key={k} className={k} d="M210 388V268M174 146C170 220 180 262 210 268C240 262 250 220 246 146" />)}
        <path d={`M174 150 Q${(174 + pouch.x) / 2} ${(150 + pouch.y) / 2 + 6} ${pouch.x} ${pouch.y + (held ? 14 : 0)}`} className="band" />
        <g transform={`translate(${pos.x} ${pos.y}) rotate(${spin})`} className={'coin ' + mode} tabIndex={0} role="button"
          aria-label={mode === 'down' ? tr('Load the pig again', '重新装填小猪') : tr('Launch the pig', '发射小猪')}
          onPointerDown={(e) => { if (mode === 'down') return reload(); if (mode === 'fly') return; e.currentTarget.setPointerCapture(e.pointerId); setMode('drag'); setPos(point(e)) }}
          onPointerMove={(e) => mode === 'drag' && setPos(point(e))}
          onPointerUp={() => mode === 'drag' && release()} onPointerCancel={() => mode === 'drag' && reload()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (mode === 'down') reload(); else if (mode === 'idle') release({ x: 110, y: 250 }) } }}>
          <circle r="72" fill="transparent" /><circle className="focus" r="80" /><image href={`${import.meta.env.BASE_URL}mascot.svg`} x="-90" y="-76" width="180" height="149" />
        </g>
      </svg>
      <p className="sling-note" aria-live="polite">{mode === 'down' && dist !== null ? tr(`${dist} m. Tap the pig to go again.`, `飞了 ${dist} 米！点击小猪再来一次。`) : tr('Drag the pig back and let go.', '向后拖动小猪，松手起飞。')}</p>
    </div>
  )
}
