// A little page on a board, as it is run: shut in a box of its own, with no way out to the network or to the board around it.

// The policy above stops all that asks for something over the network. What it doesn't cover in every browser: calls between browsers
// (WebRTC), which are taken away before the page's own scripts run, also from any frame it makes; and links that open a connection ahead of time.
// (And a canvas takes the board's colours by name, as the rest of a page does.)
// And the tap that woke it reaches it too: the board says where, and it is done there again.
// And a page may only move the keyboard about once someone is in it: not take it from whoever is writing beside it.
const ALONE = `<script>(()=>{for(const k of ["RTCPeerConnection","webkitRTCPeerConnection","WebTransport"])try{delete window[k]}catch{}
const no="iframe,frame,object,embed,portal,fencedframe,link",E=Element.prototype,S=E.attachShadow,F=HTMLElement.prototype.focus,cut=n=>{if(!n.querySelectorAll)return;for(const e of [n,...n.querySelectorAll("*")]){if(e.matches&&e.matches(no))e.remove();else if(e.shadowRoot)watch(e.shadowRoot)}},seen=new WeakSet(),watch=r=>{if(seen.has(r))return;seen.add(r);new MutationObserver(l=>{for(const m of l)m.addedNodes.forEach(cut)}).observe(r,{childList:true,subtree:true});cut(r)};watch(document);
E.attachShadow=function(o){const r=S.call(this,o);watch(r);return r};for(const o of [E,ShadowRoot.prototype])delete o.setHTMLUnsafe;delete Document.parseHTMLUnsafe;
HTMLElement.prototype.focus=function(o){if(document.hasFocus())F.call(this,o)};window.focus=()=>{};
const hue=v=>typeof v=="string"&&v.includes("var(")?v.replace(/var\\(\\s*(--[\\w-]+)[^)]*\\)/g,(_,n)=>getComputedStyle(document.body||document.documentElement).getPropertyValue(n).trim()):v;
for(const C of [CanvasRenderingContext2D,window.OffscreenCanvasRenderingContext2D])if(C)for(const k of ["fillStyle","strokeStyle","shadowColor"]){const d=Object.getOwnPropertyDescriptor(C.prototype,k);Object.defineProperty(C.prototype,k,{...d,set(v){d.set.call(this,hue(v))}})}
const stop=CanvasGradient.prototype.addColorStop;CanvasGradient.prototype.addColorStop=function(a,c){return stop.call(this,a,hue(c))};
addEventListener("message",e=>{const t=e.source===parent&&parent!==window&&e.data&&e.data.tap;if(!Array.isArray(t))return;e.stopImmediatePropagation();const x=t[0]*innerWidth,y=t[1]*innerHeight,n=document.elementFromPoint(x,y);if(!n)return;for(const [C,k] of [[PointerEvent,"pointerdown"],[MouseEvent,"mousedown"],[PointerEvent,"pointerup"],[MouseEvent,"mouseup"],[MouseEvent,"click"]])n.dispatchEvent(new C(k,{bubbles:true,cancelable:true,composed:true,view:window,clientX:x,clientY:y,pointerId:1,isPrimary:true,buttons:k.endsWith("down")?1:0}))});
document.currentScript.remove()})()</script>`;
/** A figure's own page. Still: no scripts at all, so its height can be read. Live: scripts, but shut in a box of its own. */
export const figure = (
  html: string,
  live = false,
) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">${live ? ALONE : ""}<style>
:root{color-scheme:light dark;--ink:#22211e;--soft:#6f6c65;--line:#e4e1da;--paper:#fff;--accent:#2563d9;--good:#3a7a56;--bad:#b0503a}@media(prefers-color-scheme:dark){:root{--ink:#e9e7e2;--soft:#9d9a92;--line:#35342f;--paper:#21201e;--accent:#8ab0ff;--good:#83bd9a;--bad:#e09078}}
*{box-sizing:border-box}html{background:transparent}body{margin:0;color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"PingFang TC",sans-serif;overflow-wrap:anywhere}svg{max-width:100%}button,input{font:inherit;accent-color:var(--accent)}</style><body>${html.replace(/<(link|iframe|frame|object|embed)\b[^>]*>/gi, "").replace(/\bshadowroot(mode)?\s*=/gi, "data-was=")}`;
export const STUCK = `<style>body{display:grid;place-content:center;justify-items:center;min-height:100vh;padding:16px;text-align:center;color:var(--soft)}a{color:var(--accent)}</style><p style="margin:0 0 6px">This page never comes to rest, so it isn't running.</p><a href="?live&anyway">Run it anyway</a>`;
