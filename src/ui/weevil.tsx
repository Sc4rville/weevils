import { useEffect, useRef, useState } from 'react'
import './weevil.css'

/** A solid, articulated cousin of the icon. Three faces, six planted feet, no per-frame JS. */
export function Weevil({ walking = false, className = '' }: { walking?: boolean; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let visible = true
    const update = () => setAwake(visible && !document.hidden)
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    if (ref.current) observer?.observe(ref.current)
    document.addEventListener('visibilitychange', update)
    update()
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', update) }
  }, [])
  return <span ref={ref} className={`weevil-character ${walking ? 'walking' : 'resting'}${awake ? '' : ' paused'} ${className}`} aria-hidden="true">
    <svg viewBox="0 0 280 210" focusable="false">
      <ellipse className="wv-ground" cx="140" cy="182" rx="88" ry="10" />
      <g className="wv-travel">
        <g className="wv-leg wv-leg-a wv-far"><path d="M94 118 68 142 58 171 70 176 85 149 110 137Z" /></g>
        <g className="wv-leg wv-leg-b wv-far"><path d="M136 117 126 147 130 175 143 174 145 146 152 125Z" /></g>
        <g className="wv-leg wv-leg-a wv-far"><path d="M173 113 190 135 205 161 217 156 203 124 185 106Z" /></g>
        <g className="wv-body">
          <path className="wv-face" d="M57 99Q55 63 97 48Q134 33 170 62L193 98 151 151 91 146Q58 135 57 99Z" />
          <path className="wv-top" d="M57 91Q58 62 97 48Q134 33 170 62L131 99 84 114Z" />
          <path className="wv-side" d="M84 114 131 99 170 62 193 98 151 151 105 158 85 141Z" />
          <path className="wv-seam" d="M100 48 109 51 142 87 138 92Z" />
          <g className="wv-head">
            <path className="wv-face" d="M151 64 181 47Q196 43 210 58L218 91 188 118 156 98Z" />
            <path className="wv-top" d="M151 64 181 47Q196 43 210 58L184 79Z" />
            <path className="wv-side" d="M184 79 210 58 218 91 188 118Z" />
            <g className="wv-nose">
              <path className="wv-face" d="M202 89 236 100 252 137 238 146 220 115 195 106Z" />
              <path className="wv-top" d="M202 89 236 100 224 109 195 99Z" />
              <path className="wv-side" d="M236 100 252 137 244 142 224 109Z" />
            </g>
            <path className="wv-eye" d="M199 77Q207 75 207 82L207 88Q199 92 198 85Z" />
            <path className="wv-glint" d="M201 78 204 78 204 81 201 82Z" />
            <g className="wv-feelers"><path className="wv-side" d="M182 53 174 31 179 28 188 50Z" /><path className="wv-top" d="M174 31 166 26 166 20 174 19 180 27Z" /><path className="wv-face" d="M203 53 214 36 220 38 210 59Z" /><path className="wv-top" d="M214 36 215 27 222 25 226 31 221 39Z" /></g>
          </g>
        </g>
        <g className="wv-leg wv-leg-b"><path className="wv-face" d="M83 126 59 147 57 180 70 186 76 155 100 139Z" /><path className="wv-top" d="M83 126 100 139 76 155 59 147Z" /><path className="wv-side" d="M76 155 70 186 77 181 83 152Z" /></g>
        <g className="wv-leg wv-leg-a"><path className="wv-face" d="M123 139 116 162 131 190 145 186 133 159 140 144Z" /><path className="wv-top" d="M123 139 140 144 133 159 116 162Z" /><path className="wv-side" d="M133 159 145 186 152 179 140 154Z" /></g>
        <g className="wv-leg wv-leg-b"><path className="wv-face" d="M169 125 178 148 193 175 205 168 192 141 183 119Z" /><path className="wv-top" d="M169 125 183 119 192 141 178 148Z" /><path className="wv-side" d="M192 141 205 168 211 161 199 137Z" /></g>
      </g>
    </svg>
  </span>
}
