import { Component, createRef, type HTMLAttributes } from 'react'

type Props = HTMLAttributes<HTMLDivElement> & {
  layoutKey: unknown
  visibilityKey?: unknown
  direct?: boolean
}
type Item = HTMLElement | SVGGraphicsElement
type Snapshot = Map<Item, { rect: DOMRect; canvas?: SVGSVGElement | null }>
const selector = '.part-line,.gallery > article,.list,.drawing [data-solid]'
const motionAllowed = () => matchMedia('screen and (prefers-reduced-motion: no-preference)').matches

// Capture keyed nodes *before* React edits them. CSS can't interpolate grid
// reordering, auto heights or the path data of a freshly drawn pencil stroke.
// Animate only their presentation. The saved design changes immediately.
export class MotionLayout extends Component<Props, object, Snapshot | null> {
  private root = createRef<HTMLDivElement>()
  private running = new Map<Item, Animation>()
  getSnapshotBeforeUpdate(previous: Props) {
    if (
      this.props.direct ||
      previous.direct ||
      (previous.layoutKey === this.props.layoutKey && previous.visibilityKey === this.props.visibilityKey) ||
      !motionAllowed()
    )
      return null
    const root = this.root.current!
    const frame: Snapshot = new Map()
    const targets = root.matches('.overlay') ? '.dialog' : selector
    const list = root.querySelector('.list')?.getBoundingClientRect()
    for (const node of root.querySelectorAll<Item>(targets)) {
      const rect = node.getBoundingClientRect()
      if (list && node.matches('.part-line') && (rect.bottom < list.top || rect.top > list.bottom)) continue
      if (rect.width && rect.height && rect.bottom >= 0 && rect.top <= innerHeight)
        frame.set(node, { rect, canvas: node instanceof SVGGraphicsElement ? node.ownerSVGElement : null })
    }
    return frame
  }
  componentDidUpdate(_props: Props, _state: object, before: Snapshot | null) {
    if (!before) return
    const root = this.root.current!
    const styles = getComputedStyle(root)
    const timing = {
      duration: parseFloat(styles.getPropertyValue('--layout-time')),
      easing: styles.getPropertyValue('--ease').trim(),
    }
    // Batch layout reads. Supersede an unfinished transition at its current
    // visual position instead of replaying a queue of earlier edits.
    for (const animation of this.running.values()) animation.cancel()
    this.running.clear()
    const next = new Map<Item, DOMRect>()
    for (const node of before.keys()) if (node.isConnected) next.set(node, node.getBoundingClientRect())
    for (const [node, { rect: old, canvas }] of before) {
      const rect = next.get(node)
      if (!rect) {
        if (node.matches('.part-line,article')) fadeOut(node, old)
        if (canvas?.isConnected && node.matches('g[data-solid]')) {
          const ghost = node.cloneNode(true) as SVGGElement
          ghost.removeAttribute('data-solid')
          ghost.setAttribute('aria-hidden', 'true')
          ghost.classList.add('departing-shape')
          canvas.appendChild(ghost)
          vanish(ghost)
        }
        continue
      }
      if (!rect.width || !rect.height) continue
      const dx = old.left - rect.left,
        dy = old.top - rect.top
      let frames: Keyframe[]
      if (node.matches('.list,.dialog')) {
        if (Math.abs(old.height - rect.height) < 1) continue
        frames = [{ height: old.height + 'px' }, { height: rect.height + 'px' }]
      } else if (node instanceof SVGGraphicsElement) {
        const sx = old.width / rect.width,
          sy = old.height / rect.height
        if (
          Math.abs(dx) +
            Math.abs(dy) +
            Math.abs(old.width - rect.width) +
            Math.abs(old.height - rect.height) <
          0.5
        )
          continue
        frames = [{ transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transform: 'none' }]
      } else {
        if (Math.abs(dx) + Math.abs(dy) < 1) continue
        frames = [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }]
      }
      const nudge =
        node instanceof SVGGraphicsElement &&
        Math.abs(dx) + Math.abs(dy) < 12 &&
        Math.abs(old.width - rect.width) + Math.abs(old.height - rect.height) < 2
      const animation = node.animate(frames, nudge ? { ...timing, duration: 140 } : timing)
      this.running.set(node, animation)
      animation.onfinish = () => {
        if (this.running.get(node) === animation) this.running.delete(node)
      }
    }
  }
  componentDidMount() {
    this.root.current?.addEventListener('pointerdown', this.settle, true)
  }
  private settle = () => {
    for (const [node, animation] of this.running) {
      if (node instanceof SVGGraphicsElement) animation.finish()
    }
  }
  componentWillUnmount() {
    this.root.current?.removeEventListener('pointerdown', this.settle, true)
    if (this.root.current?.matches('.overlay') && motionAllowed())
      fadeOut(this.root.current, this.root.current.getBoundingClientRect())
    for (const animation of this.running.values()) animation.cancel()
  }
  render() {
    const { layoutKey, visibilityKey, direct, ...attrs } = this.props
    return <div {...attrs} ref={this.root} />
  }
}

// Only visual copies survive removal. They never retain focus or accept clicks.
export function menuExit(node: HTMLDivElement | null) {
  if (node)
    return () => {
      if (motionAllowed()) fadeOut(node, node.getBoundingClientRect())
    }
}
function fadeOut(node: Item, rect: DOMRect) {
  if (!rect.width || !rect.height) return
  const copy = node.cloneNode(true) as HTMLElement
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  copy.querySelectorAll('.menu,.scrim,input[type=file]').forEach((n) => n.remove())
  copy.querySelectorAll('[id],[autofocus],[role]').forEach((n) => {
    n.removeAttribute('id')
    n.removeAttribute('autofocus')
    n.removeAttribute('role')
  })
  copy.querySelectorAll('textarea').forEach((el) => {
    el.value = el.value.slice(0, 2000)
  })
  copy.className =
    'departing ' +
    (node.matches('.part-line')
      ? 'former-row'
      : node.matches('.menu')
        ? 'former-menu'
        : node.matches('.overlay')
          ? 'former-overlay'
          : 'former-card')
  Object.assign(copy.style, {
    left: rect.left + 'px',
    top: rect.top + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
  })
  document.body.appendChild(copy)
  vanish(copy)
}
function vanish(copy: Element) {
  const exit = copy.animate([{ opacity: 0.7 }, { opacity: 0, translate: '0 -5px' }], {
    duration: 165,
    easing: 'ease-out',
  })
  exit.onfinish = exit.oncancel = () => copy.remove()
}
