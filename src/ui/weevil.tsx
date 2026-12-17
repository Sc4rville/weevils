import { useEffect, useId, useRef, useState } from 'react'
import './weevil.css'

/** One stalk in the foreground. The lower face catches the light reflected from the leaf. */
function Sprig({ at }: { at: string }) {
  return <g transform={at}>
    <path fill="#183957" d="M0 0Q-5-45-35-79Q-6-61 5-9Q8-45 38-54Q14-42 6 2Z" />
    <path fill="#30777b" d="M-10-37Q-48-36-53-65Q-23-64-10-37M-21-60Q-46-76-39-95Q-18-88-21-60M6-13Q5-54 42-60Q35-24 6-13" />
    <path fill="#7bd0ad" d="M-53-65Q-23-64-10-37Q-27-55-53-65M-21-60Q-24-82-39-95Q-18-88-21-60M6-13Q5-54 42-60Q19-53 6-13" />
  </g>
}

/** Feet move in leaf coordinates, so a planted tripod stays put as the thorax passes over it. */
function Legs({ far = false }: { far?: boolean }) {
  return <g transform={far ? 'translate(18 -7)' : undefined}>
    {[126, 177, 225].map((x, i) => <g key={x} transform={`translate(${x} 220) skewX(${[-14, 5, 14][i]}) scale(1 ${i === 2 ? .77 : .89})`}>
      <g className={`wv-leg ${(i === 1) !== far ? 'wv-b' : 'wv-a'}`}>
        <path fill="#221934" d="M-4-55Q12-59 8-46L-4-29L0-10Q15-9 12-1Q9 2-6 0Q-11-1-12-7L-17-31Q-17-35-4-55Z" />
        <path fill={far ? '#493564' : '#7751b5'} d="M-4-55Q2-59 7-51L-10-30L-17-31Q-17-35-4-55Z" />
        <path fill={far ? '#302441' : '#49316f'} d="M-10-30L-4-29L0-10L-6-6ZM-6-6Q5-12 11-5L8-3H-5Z" />
        {!far && <path fill="#c6a2ff" d="M-17-31L-4-55L0-54L-13-32Z" />}
      </g>
    </g>)}
  </g>
}

function Orchard({ id, miniature }: { id: string; miniature: boolean }) {
  return <>
    <defs>
      <radialGradient id={id + 'sun'} cx=".58" cy=".52" r=".53">
        <stop stopColor="#ffe4ac" /><stop offset=".31" stopColor="#ffba9b" stopOpacity=".84" />
        <stop offset=".68" stopColor="#a075ea" stopOpacity=".42" /><stop offset="1" stopColor="#8363ef" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={id + 'leaf'} x2=".12" y2="1">
        <stop stopColor="#b6f1ad" /><stop offset=".13" stopColor="#63cfaa" /><stop offset=".45" stopColor="#298484" /><stop offset="1" stopColor="#133652" />
      </linearGradient>
      <radialGradient id={id + 'dew'} cx=".4" cy=".22" r=".8">
        <stop stopColor="#fff7d5" /><stop offset=".25" stopColor="#d2fff7" /><stop offset=".68" stopColor="#69dbec" /><stop offset=".86" stopColor="#4a9ebb" /><stop offset="1" stopColor="#d6fff0" />
      </radialGradient>
    </defs>
    {!miniature && <>
      <ellipse cx="198" cy="145" rx="220" ry="138" fill={`url(#${id}sun)`} />
      <circle cx="270" cy="121" r="52" fill="#ffefc7" opacity=".8" />
      <path fill="#7b59b4" opacity=".45" d="M-5 236Q60 142 154 173T305 144Q368 106 451 166V264H-5Z" />
      <path fill="#373674" opacity=".68" d="M-5 170Q98 116 204 203Q265 234 334 173Q396 122 449 123V264H-5Z" />
      <g className="wv-wind">
        <Sprig at="translate(67 240) rotate(-17) scale(1.34)" />
        <Sprig at="translate(380 242) rotate(23) scale(1.55)" />
      </g>
      <Sprig at="translate(414 234) rotate(-7) scale(.8)" />
      <Sprig at="translate(22 247) rotate(15) scale(.84)" />
    </>}
    <path fill={`url(#${id}leaf)`} d="M-12 257Q67 204 189 210C300 214 357 215 456 178Q371 304 123 295Z" />
    <path fill="#d9ffc0" d="M-12 257Q67 204 189 210C300 214 357 215 456 178Q375 220 188 214Q67 209-12 257" />
    <path fill="#163453" opacity=".62" d="M0 258Q108 228 242 230T454 179Q346 309 11 293Z" />
    <path fill="#56c09b" opacity=".7" d="M21 251Q90 225 233 229T454 179Q379 238 234 234T21 251" />
    <path fill="#3ba58d" opacity=".58" d="M195 233Q245 238 270 279Q242 248 195 233M302 229Q338 230 351 254Q331 235 302 229M106 236L184 271Q138 244 106 236" />
    <ellipse cx="328" cy="213" rx="17" ry="3" fill="#164255" opacity=".46" />
    <g className="wv-dew">
      <path fill={`url(#${id}dew)`} d="M310 201Q310 186 324 185C345 184 348 214 326 214Q310 214 310 201Z" />
      <ellipse cx="320" cy="192" rx="5" ry="3" transform="rotate(-32 320 192)" fill="white" />
      <path fill="#f3fff5" d="M321 210Q335 209 337 199Q337 214 321 210Z" />
    </g>
  </>
}

function Beetle({ id }: { id: string }) {
  return <>
    <defs>
      <linearGradient id={id + 'shell'} x1=".7" y1="0" x2=".28" y2="1">
        <stop stopColor="#f4cdff" /><stop offset=".32" stopColor="#b493ff" /><stop offset=".72" stopColor="#8654ec" /><stop offset="1" stopColor="#48328b" />
      </linearGradient>
      <linearGradient id={id + 'cheek'} x1="1" y1="0" x2=".32" y2=".95">
        <stop stopColor="#c491ff" /><stop offset=".46" stopColor="#8153c9" /><stop offset="1" stopColor="#392768" />
      </linearGradient>
      <radialGradient id={id + 'shadow'}>
        <stop stopColor="#161528" stopOpacity=".84" /><stop offset="1" stopColor="#19182c" stopOpacity="0" />
      </radialGradient>
    </defs>
    <ellipse className="wv-travel" cx="178" cy="218" rx="98" ry="9" fill={`url(#${id}shadow)`} />
    <Legs far />
    <g className="wv-travel">
      <g className="wv-body">
        <path fill="#291b46" d="M92 150Q89 206 174 205Q236 204 253 158L222 119Z" />
        <path fill="#574095" d="M110 185Q168 217 217 184Q161 226 110 185" />
        <g className="wv-shell">
          <path fill={`url(#${id}shell)`} d="M87 156C82 108 118 76 164 83Q211 88 224 137Q224 159 213 172Q158 202 99 180Q89 174 87 156Z" />
          <path fill="#493080" d="M87 156Q107 180 153 164L182 147L217 157L213 172Q158 202 99 180Q89 174 87 156Z" />
          <path fill="#7042ba" d="M153 164L182 147L217 157L213 172L183 183Z" />
          <path fill="#8554da" d="M87 156Q92 120 122 104L140 137L153 164Q106 181 87 156Z" />
          <path fill="#caa5ff" d="M122 104Q152 83 180 95L140 137L102 142Z" opacity=".58" />
          <path fill="#f3d9ff" d="M88 136Q102 76 166 84Q194 89 208 109Q142 57 88 136" />
          <path fill="#fff1fd" d="M118 106Q132 91 155 94Q135 98 123 109Z" />
          <path fill="#593691" d="M183 91Q203 117 182 147L159 160Q201 130 183 91Z" />
          <path fill="#b596ff" d="M182 147Q210 115 183 91Q205 122 182 147Z" />
        </g>
        <g className="wv-head">
          <g className="wv-far-antenna">
            <path fill="#34204e" d="M255 123Q266 80 295 82Q269 89 263 124Z" />
            <path fill="#8557c9" d="M286 85Q285 73 300 75Q311 81 301 88Q290 92 286 85Z" />
            <path fill="#eedaff" d="M287 82Q291 70 303 78Q294 76 287 82Z" />
          </g>
          <ellipse cx="273" cy="134" rx="12" ry="16" fill="#28193e" />
          <path fill={`url(#${id}cheek)`} d="M197 143C197 106 237 88 267 110Q288 127 278 157Q264 188 230 182Q201 179 197 143Z" />
          <path fill="#322054" d="M197 139Q209 178 262 162L275 163Q261 190 230 182Q199 178 197 139Z" />
          <path fill="#dcafff" d="M209 114Q245 82 275 120Q245 97 209 114" />
          <g className="wv-snout">
            <path fill="#372055" d="M262 142Q302 134 315 171Q321 185 306 186Q300 186 297 178Q290 160 261 161Z" />
            <path fill="#8752d9" d="M262 142Q302 134 315 171L309 176Q302 151 262 151Z" />
            <path fill="#e2bbff" d="M266 142Q298 135 311 163Q295 143 266 145Z" />
            <path fill="#241934" d="M298 177L309 176L316 171Q323 186 307 187Q300 187 298 177Z" />
            <path fill="#c394fb" d="M309 176L316 171L317 175L312 178Z" />
          </g>
          <g className="wv-eye">
            <ellipse cx="244" cy="137" rx="18" ry="20" fill="#efcbff" />
            <ellipse cx="246" cy="138" rx="17" ry="19" fill="#17112f" />
            <g className="wv-gaze">
              <ellipse cx="249" cy="141" rx="11" ry="14" fill="#0c0a23" />
              <path fill="#7449a1" d="M236 146Q247 156 258 145Q249 162 236 146Z" />
              <circle cx="251" cy="130" r="5.6" fill="#fff9ee" />
              <circle cx="241" cy="136" r="2.1" fill="#d2e7ff" />
            </g>
          </g>
          <path fill="#d986c2" d="M223 155Q230 151 235 156Q228 161 223 155" />
          <g className="wv-antenna">
            <path fill="#352352" d="M218 116Q217 82 199 68Q229 77 226 113Z" />
            <path fill="#af84f6" d="M226 112Q229 86 199 68Q229 81 226 112Z" />
            <path fill="#4a2b75" d="M206 74C177 77 181 48 200 55Q213 61 206 74Z" />
            <path fill="#bb96ff" d="M188 68Q181 53 198 54Q207 56 208 65Z" />
            <path fill="#f6dbff" d="M188 63Q188 54 199 56Q191 58 188 63Z" />
          </g>
        </g>
      </g>
    </g>
    <Legs />
  </>
}

/** The same setting in motion and at rest. Each instance owns its paint servers, even mid-transition. */
export function Weevil({ walking = false, miniature = false, className = '' }: { walking?: boolean; miniature?: boolean; className?: string }) {
  const id = useId()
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
    <svg viewBox={miniature ? '14 32 360 224' : '0 0 440 300'} focusable="false">
      <Orchard id={id} miniature={miniature} />
      <Beetle id={id} />
    </svg>
  </span>
}
