// What weevils changes in a running site's pages so it works inside the app's sandboxed frame (server/site-proxy.ts).
//
// The frame has no origin of its own (CSP sandbox, never allow-same-origin): nothing ties what it loads to the site,
// except the address. A site written for the root of its domain asks for « /assets/app.js » or « /api/prices », which
// would reach weevils. So every address of the site carries its marker, in one of two forms:
//   - a page: « /dashboard?__wv=<marker> », its path left as the site wrote it (its router reads location.pathname);
//   - anything a page loads: « /__wv/<marker>/assets/app.js », so what that loads relatively stays inside.
// Three layers put it there: the page's own HTML (its src, href, action… and an import map, which sends every module
// the page imports, static or dynamic, relative or absolute, to the prefixed form), its stylesheets (url(), @import),
// and a small script on top of each page for what its code asks later (fetch, XMLHttpRequest, EventSource, WebSocket,
// sendBeacon, window.open, history, elements and styles it adds, links it follows). Safari keeps a sandboxed page from
// changing its path in place (history.pushState): there the change becomes a real visit of the new address, as routers
// do on their own when pushState fails. That script also lends the page in-memory storage and cookies, which a
// sandboxed page has none of. Pure, tested alone (site-rewrite.test.ts).

export const SITE_PARAM = '__wv'
/** The prefix of a site's resources: « /__wv/<marker>/… ». */
export const SITE_PREFIX = '/__wv/'
/** The frame's name while it shows a site (« __wv:<marker> »): what brings it back when it leaves with no marker. */
export const NAME_PREFIX = '__wv:'

const LOOPBACK_URL = /^https?:\/\/(?:127\.\d+\.\d+\.\d+|localhost|\[::1\]|0\.0\.0\.0)(?::\d{1,5})?(?=\/|$)/i

/** An address the site wrote for itself (« /x », or its own loopback address), as a path; else null. */
function ownPath(v: string): string | null {
  const t = v.trim()
  const loop = LOOPBACK_URL.exec(t)
  const p = loop ? t.slice(loop[0].length) || '/' : t
  if (!p.startsWith('/') || p.startsWith('//')) return null
  if (p.startsWith(SITE_PREFIX) || new RegExp(`[?&]${SITE_PARAM}=`).test(p)) return null
  return p
}

/** A resource of the site, in the prefixed form. */
export const resourcePath = (path: string, marker: string) => `${SITE_PREFIX}${marker}${path.startsWith('/') ? path : `/${path}`}`

/** A page of the site, with the marker in its query (before its fragment). */
export function pagePath(path: string, marker: string): string {
  const h = path.indexOf('#')
  const hash = h < 0 ? '' : path.slice(h)
  const base = h < 0 ? path : path.slice(0, h)
  return `${base}${base.includes('?') ? '&' : '?'}${SITE_PARAM}=${marker}${hash}`
}

const fixResource = (v: string, marker: string) => {
  const p = ownPath(v)
  return p === null ? v : resourcePath(p, marker)
}
const fixPage = (v: string, marker: string) => {
  const p = ownPath(v)
  return p === null ? v : pagePath(p, marker)
}
const fixSrcset = (v: string, marker: string) =>
  v
    .split(',')
    .map((part) => {
      const m = /^(\s*)(\S+)(.*)$/s.exec(part)
      return m ? `${m[1]}${fixResource(m[2], marker)}${m[3]}` : part
    })
    .join(',')

const ATTR = /(\s)(src|href|action|formaction|poster|data|srcset)(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi
/** Tags whose href or action opens a page (it keeps its own path); every other address is a resource. */
const PAGE_TAGS = /^(a|area|form|button|input)$/i

/** The site's own addresses in a page's tags, with the marker. Text between tags, scripts included, is left alone. */
export function rewriteHtml(html: string, marker: string): string {
  return html.replace(/<([a-zA-Z][\w:-]*)(\s[^<>]*)>/g, (tag, name: string, attrs: string) => {
    const page = PAGE_TAGS.test(name)
    const fixed = attrs.replace(ATTR, (m, sp: string, attr: string, eq: string, dq?: string, sq?: string, bare?: string) => {
      const v = dq ?? sq ?? bare ?? ''
      const a = attr.toLowerCase()
      const out = a === 'srcset' ? fixSrcset(v, marker) : page && (a === 'href' || a === 'action' || a === 'formaction') ? fixPage(v, marker) : fixResource(v, marker)
      if (out === v) return m
      const q = dq !== undefined ? '"' : sq !== undefined ? "'" : '"'
      return `${sp}${attr}${eq}${q}${out}${q}`
    })
    return fixed === attrs ? tag : `<${name}${fixed}>`
  })
}

/** The site's own addresses in a stylesheet (url(), @import), in the prefixed form. */
export function rewriteCss(css: string, marker: string): string {
  return css
    .replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi, (m, q: string, u: string) => {
      const out = fixResource(u, marker)
      return out === u ? m : `url(${q}${out}${q})`
    })
    .replace(/@import\s+(["'])([^"']*)\1/gi, (m, q: string, u: string) => {
      const out = fixResource(u, marker)
      return out === u ? m : `@import ${q}${out}${q}`
    })
}

/** The import map that sends every module of the site to its prefixed form; the page's own one, completed, if it has
 *  one (only one is read). */
function importMap(html: string, marker: string): { html: string; ours: string } {
  const root = `${SITE_PREFIX}${marker}/`
  const own = /(<script\b[^>]*\btype\s*=\s*["']?importmap["']?[^>]*>)([\s\S]*?)(<\/script>)/i.exec(html)
  const complete = (map: { imports?: Record<string, string>; scopes?: Record<string, Record<string, string>> }) => {
    const fix = (o: Record<string, string> = {}) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? fixResource(v, marker) : v]))
    return {
      ...map,
      imports: { ...fix(map.imports), '/': map.imports?.['/'] ? fixResource(map.imports['/'], marker) : root, [root]: root },
      ...(map.scopes ? { scopes: Object.fromEntries(Object.entries(map.scopes).map(([k, v]) => [k, fix(v)])) } : {}),
    }
  }
  if (own) {
    try {
      const merged = JSON.stringify(complete(JSON.parse(own[2])))
      return { html: html.slice(0, own.index) + own[1] + merged + own[3] + html.slice(own.index + own[0].length), ours: '' }
    } catch {
      return { html, ours: '' }
    }
  }
  return { html, ours: `<script type="importmap">${JSON.stringify(complete({}))}</script>` }
}

/** A page of the site, ready for the frame: its tags rewritten, the script and the import map on top (after an early
 *  <meta charset>, else right after <head>, else first). Bytes are kept as they are (latin1 in, latin1 out). */
export function rewritePage(page: Buffer, marker: string): Buffer {
  const map = importMap(rewriteHtml(page.toString('latin1'), marker), marker)
  const text = map.html
  const top = siteShim(marker) + map.ours
  const charset = /<meta[^>]+charset[^>]*>/i.exec(text.slice(0, 4096))
  const head = /<head(?:\s[^>]*)?>/i.exec(text)
  const htmlTag = /<html(?:\s[^>]*)?>/i.exec(text)
  const at = charset ? charset.index + charset[0].length : head ? head.index + head[0].length : htmlTag ? htmlTag.index + htmlTag[0].length : (/^\s*<!doctype[^>]*>/i.exec(text)?.[0].length ?? 0)
  return Buffer.from(text.slice(0, at) + top + text.slice(at), 'latin1')
}

/** The script on top of each page (plain ES5; each part on its own: one that fails leaves the page as it was). */
export function siteShim(marker: string): string {
  const js = `(function(){
var P=${JSON.stringify(SITE_PARAM)},M=${JSON.stringify(marker)},PRE=${JSON.stringify(SITE_PREFIX)}+M,H=location.host,Q=new RegExp("(^\\\\?|&)"+P+"=");
function abs(u){try{return new URL(String(u),document.baseURI)}catch(e){return null}}
function own(x){return !!x&&/^(https?|wss?):$/.test(x.protocol)&&x.host===H}
function marked(x){return x.pathname===PRE||x.pathname.indexOf(PRE+"/")===0||Q.test(x.search)}
function res(u){var x=abs(u);if(!own(x)||marked(x))return u;x.pathname=PRE+x.pathname;return x.href}
function page(u){var x=abs(u);if(!own(x)||marked(x))return u;x.search=(x.search?x.search+"&":"?")+P+"="+M;return x.href}
function set(u){return String(u).split(",").map(function(p){var m=/^(\\s*)(\\S+)([\\s\\S]*)$/.exec(p);return m?m[1]+res(m[2])+m[3]:p}).join(",")}
function css(t){return String(t).replace(/url\\(\\s*(["']?)([^"')]*)\\1\\s*\\)/g,function(m,q,u){var r=res(u);return r===u?m:"url("+q+r+q+")"})}
function tryit(f){try{f()}catch(e){}}
tryit(function(){var F=window.fetch;if(F)window.fetch=function(i,o){try{if(typeof i==="string"||i instanceof URL)i=res(i);else if(i&&i.url){var u=res(i.url);if(u!==i.url)i=new Request(u,i)}}catch(e){}return F.call(this,i,o)}});
tryit(function(){var O=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){var a=[].slice.call(arguments);a[1]=res(u);return O.apply(this,a)}});
function wrap(name,fix,keys){tryit(function(){var C=window[name];if(!C)return;var W=function(u,o){u=fix(u);return arguments.length>1?new C(u,o):new C(u)};W.prototype=C.prototype;(keys||[]).forEach(function(k){W[k]=C[k]});window[name]=W})}
wrap("EventSource",res,["CONNECTING","OPEN","CLOSED"]);
wrap("WebSocket",function(u){var x=abs(u);if(!x)return u;if(x.protocol==="http:")x.protocol="ws:";if(x.protocol==="https:")x.protocol="wss:";return res(x.href)},["CONNECTING","OPEN","CLOSING","CLOSED"]);
tryit(function(){var B=navigator.sendBeacon;if(B)navigator.sendBeacon=function(u,d){return B.call(navigator,res(u),d)}});
tryit(function(){var O=window.open;window.open=function(u,t,f){return O.call(window,u==null||u===""?u:page(u),t,f)}});
tryit(function(){["pushState","replaceState"].forEach(function(k){var f=history[k];history[k]=function(s,t,u){if(u==null||u==="")return f.call(this,s,t);var to=page(u);try{return f.call(this,s,t,to)}catch(e){if(!e||e.name!=="SecurityError")throw e;location[k==="pushState"?"assign":"replace"](to)}}})});
function hook(C,p,fix){tryit(function(){var d=Object.getOwnPropertyDescriptor(C.prototype,p);if(!d||!d.set)return;Object.defineProperty(C.prototype,p,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){d.set.call(this,fix(v))}})})}
hook(HTMLImageElement,"src",res);hook(HTMLImageElement,"srcset",set);hook(HTMLScriptElement,"src",res);hook(HTMLLinkElement,"href",res);hook(HTMLMediaElement,"src",res);hook(HTMLSourceElement,"src",res);hook(HTMLSourceElement,"srcset",set);hook(HTMLIFrameElement,"src",page);hook(HTMLAnchorElement,"href",page);hook(HTMLFormElement,"action",page);
function fixAttr(t,k,v){t=String(t).toUpperCase();k=String(k).toLowerCase();if(k==="srcset")return set(v);if((k==="href"&&(t==="A"||t==="AREA"))||(k==="action"&&t==="FORM")||(k==="formaction")||(k==="src"&&t==="IFRAME"))return page(v);if(k==="src"||k==="poster"||(k==="href"&&t==="LINK")||(k==="data"&&t==="OBJECT"))return res(v);return v}
tryit(function(){var S=Element.prototype.setAttribute;Element.prototype.setAttribute=function(k,v){return S.call(this,k,fixAttr(this.tagName,k,v))}});
function fixStyle(el){var t=el.textContent,u=css(t);if(u!==t)el.textContent=u}
function fixEl(el){if(!el||el.nodeType!==1)return;if(el.tagName==="STYLE")return fixStyle(el);["src","href","action","poster","srcset","formaction"].forEach(function(k){var v=el.getAttribute(k);if(v!=null){var f=fixAttr(el.tagName,k,v);if(f!==v)el.setAttribute(k,f)}})}
tryit(function(){new MutationObserver(function(ms){ms.forEach(function(m){if(m.type==="characterData"){var p=m.target.parentNode;if(p&&p.tagName==="STYLE")fixStyle(p);return}if(m.target&&m.target.tagName==="STYLE")fixStyle(m.target);[].forEach.call(m.addedNodes,function(n){if(n.nodeType!==1)return;fixEl(n);if(n.querySelectorAll)[].forEach.call(n.querySelectorAll("[src],[href],[action],[poster],[srcset],[formaction],style"),fixEl)})})}).observe(document.documentElement,{childList:true,subtree:true,characterData:true})});
tryit(function(){document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href],area[href]");if(a&&a.getAttribute("href").charAt(0)!=="#"){var p=page(a.href);if(p!==a.href)a.href=p}},true);document.addEventListener("submit",function(e){var f=e.target;if(f&&f.getAttribute){var p=page(f.action);if(p!==f.action)f.action=p}},true)});
tryit(function(){var N=window.navigation;if(N&&N.addEventListener)N.addEventListener("navigate",function(e){try{var x=abs(e.destination.url);if(!e.cancelable||e.hashChange||e.downloadRequest||e.formData||!own(x)||marked(x)||e.destination.sameDocument)return;if(e.navigationType!=="push"&&e.navigationType!=="replace")return;e.preventDefault();location[e.navigationType==="replace"?"replace":"assign"](page(x.href))}catch(_){}})});
tryit(function(){if(!window.name||window.name.indexOf(${JSON.stringify(NAME_PREFIX)})===0)window.name=${JSON.stringify(NAME_PREFIX)}+M});
function mem(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}
["localStorage","sessionStorage"].forEach(function(k){try{window[k].length}catch(e){tryit(function(){Object.defineProperty(window,k,{value:mem(),configurable:true})})}});
try{document.cookie}catch(e){var j={};tryit(function(){Object.defineProperty(document,"cookie",{configurable:true,get:function(){return Object.keys(j).map(function(k){return k+"="+j[k]}).join("; ")},set:function(v){var p=String(v).split(";")[0],i=p.indexOf("=");if(i>0)j[p.slice(0,i).trim()]=p.slice(i+1).trim()}})})}
})();`
  return `<script>${js}</script>`
}
