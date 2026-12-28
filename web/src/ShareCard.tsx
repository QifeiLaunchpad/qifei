import { useEffect, useRef, useState } from 'react'
import { BRAND } from './config'
import { fmt, money, SUPPLY, type Token } from './lib'
import { useTr } from './i18n'

const W = 1200, H = 675, HOT = '#ff5a36', INK = '#f5f5f3', MUTE = '#a0a09c'
const F = (w: number, s: number) => `${w} ${s}px "Figtree Variable","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`
function mark(g: CanvasRenderingContext2D, x: number, y: number, s: number, ring: string) {
  g.save(); g.translate(x, y); g.scale(s / 120, s / 120); g.lineWidth = 17; g.lineCap = 'round'
  g.strokeStyle = ring; g.stroke(new Path2D('M51.90 40.52A34 34 0 1 0 79.48 68.10')); g.strokeStyle = HOT; g.stroke(new Path2D('M46 74L98 22')); g.restore()
}
/** Shrinks, then cuts, so a stranger's long token name cannot run off the card. */
function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, max: number) {
  for (g.font = F(weight, size); g.measureText(text).width > max && size > 44; g.font = F(weight, size)) size -= 4
  let s = text
  while (g.measureText(s).width > max && s.length > 1) s = [...s].slice(0, -2).join('') + '…'
  return s
}
async function draw(t: Token, holders: number | undefined, usd: number | null | undefined, l: Record<'cap' | 'holders' | 'burned' | 'paid', string>) {
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!
  await Promise.all([800, 600, 500].map((w) => document.fonts.load(F(w, 40), 'A').catch(() => [])))
  g.fillStyle = '#121212'; g.fillRect(0, 0, W, H)
  mark(g, 690, -70, 640, '#212121')
  let img: HTMLImageElement | undefined
  if (t.meta.image) { img = new Image(); img.src = t.meta.image; await img.decode().catch(() => { img = undefined }) }
  g.save(); g.beginPath(); g.arc(136, 150, 64, 0, 7); g.clip(); g.fillStyle = '#444'; g.fillRect(72, 86, 128, 128)
  if (img) { const k = Math.max(128 / img.width, 128 / img.height); g.drawImage(img, 136 - (img.width * k) / 2, 150 - (img.height * k) / 2, img.width * k, img.height * k) }
  else { g.fillStyle = INK; g.font = F(800, 48); g.textAlign = 'center'; g.fillText(t.symbol.slice(0, 2).toUpperCase(), 136, 167); g.textAlign = 'left' }
  g.restore()
  g.fillStyle = INK; g.fillText(fit(g, t.name, 800, 60, 880), 228, 148)
  g.fillStyle = MUTE; g.fillText(fit(g, '$' + t.symbol, 600, 34, 700), 228, 196)
  g.fillStyle = MUTE; g.font = F(600, 30); g.fillText(l.cap, 72, 298)
  g.fillStyle = HOT; g.fillText(fit(g, money(t.mcap, usd), 800, 132, 1050), 66, 420)
  g.fillStyle = '#121212'; g.fillRect(0, 474, W, H); g.fillStyle = '#333'; g.fillRect(72, 474, W - 144, 2)
  const cells = [[l.holders, holders === undefined ? '–' : String(holders)], [l.burned, `${((t.burned / SUPPLY) * 100).toFixed(2)}%`], [l.paid, `${fmt(t.rewards)} OKB`]]
  cells.forEach(([k, v], i) => { const x = 72 + i * 360; g.fillStyle = INK; g.font = F(800, 46); g.fillText(v, x, 540); g.fillStyle = MUTE; g.font = F(500, 25); g.fillText(k, x, 576) })
  mark(g, 68, 606, 40, INK); g.fillStyle = INK; g.font = F(700, 24); g.fillText(`${BRAND.hanzi} ${BRAND.name}`, 118, 636)
  g.fillStyle = MUTE; g.font = F(500, 22); g.textAlign = 'right'; g.fillText(`${location.host} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, W - 72, 636)
  return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'))
}

export function Share({ t, holders, usd }: { t: Token; holders?: number; usd?: number | null }) {
  const tr = useTr(), box = useRef<HTMLDialogElement>(null), [pic, setPic] = useState<{ url: string; file: File }>()
  useEffect(() => () => { if (pic) URL.revokeObjectURL(pic.url) }, [pic])
  const link = `${location.origin}/token/${t.address}`, text = `$${t.symbol} · ${BRAND.hanzi} ${BRAND.name}`
  const open = async () => {
    setPic(undefined); box.current?.showModal()
    const b = await draw(t, holders, usd, { cap: tr('Market cap', '市值'), holders: tr('holders', '持有者'), burned: tr('of supply burned', '供应量已销毁'), paid: tr('earned by holders', '持有者累计奖励') })
    setPic({ url: URL.createObjectURL(b), file: new File([b], `${t.symbol.replace(/[^\p{L}\p{N}_-]/gu, '') || 'token'}.png`, { type: 'image/png' }) })
  }
  const native = !!pic && !!navigator.canShare?.({ files: [pic.file] })
  return <><button className="btn small ghost" onClick={open}>{tr('Share', '分享')}</button>
    <dialog ref={box} className="dialog share" onClick={(e) => e.target === box.current && box.current?.close()}><div className="dialog-in"><h2>{tr('Share this token', '分享代币')}</h2>
      {pic ? <img src={pic.url} alt={tr(`Card for ${t.name}`, `${t.name} 分享卡片`)} width={W} height={H} /> : <p className="empty">{tr('Drawing the card…', '正在生成图片…')}</p>}
      <div className="row">{native && <button className="btn" onClick={() => navigator.share({ files: [pic.file], text: `${text}\n${link}` }).catch(() => {})}>{tr('Share picture', '分享图片')}</button>}
        {pic && <a className={'btn' + (native ? ' ghost' : '')} href={pic.url} download={pic.file.name}>{tr('Save picture', '保存图片')}</a>}
        <a className="btn ghost" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?${new URLSearchParams({ text, url: link })}`}>{tr('Post on X', '发到 X')}</a>
        <button className="btn ghost" onClick={() => box.current?.close()}>{tr('Close', '关闭')}</button></div>
      <p className="hint">{tr('X does not attach the picture by itself. Save it first, then add it to your post.', 'X 不会自动附上图片，请先保存，再添加到帖子中。')}</p></div></dialog></>
}
