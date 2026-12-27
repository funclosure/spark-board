// One picture with the whole screen to itself. It grows out of its place on the map and goes back there. A tap on a detail goes in, the
// next comes back out; drag, pinch and scroll do what they do on the map. Swiped down or pinched small, it closes.
export interface Shown {
  src: string;
  w: number;
  h: number;
  words: string;
  /** where it stands on the page at this moment, if it can be seen there */
  from: () => DOMRect | null;
}
/** its corner, its scale, how much of it shows and how much of what's behind it is covered */
interface At {
  x: number;
  y: number;
  s: number;
  o: number;
  b: number;
}
const TAP = 5;
export function viewer(
  el: HTMLElement,
  ask: { /** it should close */ leave(): void; /** the next one, or the one before */ step(by: number): void; calm(): boolean },
) {
  const im = el.querySelector("img")!,
    head = el.querySelector("header")!,
    under = el.querySelector("i")!,
    sides = [...head.querySelectorAll<HTMLButtonElement>("[data-by]")];
  /** the one it shows, also on its way back; `on`: it has the screen */
  let it: Shown | null = null,
    on = false,
    at: At = { x: 0, y: 0, s: 1, o: 1, b: 0 },
    raf = 0,
    quiet = 0,
    settling = 0;
  const top = () => head.offsetHeight,
    fit = (): At => {
      const pad = innerWidth <= 640 ? 0 : 24,
        h = innerHeight - top(),
        s = Math.min(2, (innerWidth - pad * 2) / it!.w, (h - pad) / it!.h);
      return { s, x: (innerWidth - it!.w * s) / 2, y: top() + (h - it!.h * s) / 2, o: 1, b: 1 };
    },
    big = () => at.s > fit().s * 1.02,
    most = () => Math.max(3, fit().s * 3),
    /** close enough to read: a long strip fills the screen's width at once */
    near = () => Math.min(most(), Math.max(fit().s * 2.5, Math.min(1, Math.max(innerWidth / it!.w, (innerHeight - top()) / it!.h))));
  /** no edge of a large picture comes further in than the screen's own */
  function kept(a: At): At {
    const one = (p: number, long: number, a: number, z: number) =>
      long <= z - a ? a + (z - a - long) / 2 : Math.min(a, Math.max(z - long, p));
    return { ...a, x: one(a.x, it!.w * a.s, 0, innerWidth), y: one(a.y, it!.h * a.s, top(), innerHeight), o: 1, b: 1 };
  }
  const closer = (x: number, y: number, s: number): At => {
    const k = s / at.s;
    return { ...at, s, x: x - (x - at.x) * k, y: y - (y - at.y) * k };
  };
  function draw() {
    // (its size is set and not scaled, so it's drawn sharp at every step)
    im.style.width = it!.w * at.s + "px";
    im.style.height = it!.h * at.s + "px";
    im.style.transform = `translate(${at.x}px,${at.y}px)`;
    im.style.opacity = String(at.o);
    under.style.opacity = head.style.opacity = String(at.b);
    el.classList.toggle("in", big());
  }
  function go(to: At, ms: number, then?: () => void) {
    cancelAnimationFrame(raf);
    clearTimeout(settling);
    const a = at,
      t0 = performance.now(),
      end = () => {
        at = to;
        draw();
        then?.();
      };
    if (ask.calm()) return end();
    const f = (t: number) => {
      const u = Math.max(0, (t - t0) / ms);
      if (u >= 1) return end();
      const e = 1 - (1 - u) ** 3,
        m = (k: keyof At) => a[k] + (to[k] - a[k]) * e;
      at = { x: m("x"), y: m("y"), s: m("s"), o: m("o"), b: m("b") };
      draw();
      raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
  }
  function take(p: Shown) {
    it = p;
    if (im.getAttribute("src") !== p.src) im.src = p.src;
    im.alt = p.words;
    head.querySelector("b")!.textContent = p.words;
    el.setAttribute("aria-label", p.words || "Picture");
  }
  /** what it grows out of, and goes back into. Out of sight: it comes and goes where it is */
  const place = (): At => {
    const r = it!.from(),
      f = fit();
    return r
      ? { x: r.x, y: r.y, s: r.width / it!.w, o: 1, b: 0 }
      : { s: f.s * 0.94, x: f.x + it!.w * f.s * 0.03, y: f.y + it!.h * f.s * 0.03, o: 0, b: 0 };
  };

  // ---- hands
  const down = new Map<number, { x: number; y: number }>();
  let moved = 0,
    way: "x" | "y" | "" = "",
    from = { x: 0, y: 0 },
    vel = { x: 0, y: 0, t: 0 };
  /** let go: it closes, goes on to another, glides on, or comes back to where it fits */
  function settle(glide = false) {
    const f = fit();
    if (at.s < f.s * 0.8) return ask.leave();
    if (big()) return go(kept(glide ? { ...at, x: at.x + vel.x * 230, y: at.y + vel.y * 230 } : at), glide ? 480 : 200);
    const dx = at.x - f.x,
      dy = at.y - f.y;
    if (glide && way === "y" && (dy > 90 || (dy > 20 && vel.y > 0.5))) return ask.leave();
    if (glide && way === "x" && (Math.abs(dx) > 70 || (Math.abs(dx) > 20 && Math.abs(vel.x) > 0.5))) {
      const by = dx < 0 ? 1 : -1;
      if (!sides.find((b) => +b.dataset.by! === by)!.disabled) return ask.step(by);
    }
    go(f, 220);
  }
  el.addEventListener("pointerdown", (e) => {
    if (e.button || !on || head.contains(e.target as Node)) return;
    if (!down.size) {
      moved = 0;
      way = "";
    }
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    from = { x: e.clientX, y: e.clientY };
    vel = { x: 0, y: 0, t: e.timeStamp };
  });
  el.addEventListener("pointermove", (e) => {
    const p = down.get(e.pointerId);
    if (!p || !on) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (down.size === 1) {
      moved += Math.hypot(dx, dy);
      if (moved < TAP) return;
      cancelAnimationFrame(raf);
      if (!el.classList.contains("drag")) {
        el.classList.add("drag");
        el.setPointerCapture(e.pointerId);
      }
      const dt = Math.max(1, e.timeStamp - vel.t);
      vel = { x: vel.x * 0.6 + (dx / dt) * 0.4, y: vel.y * 0.6 + (dy / dt) * 0.4, t: e.timeStamp };
      if (big()) at = kept({ ...at, x: at.x + dx, y: at.y + dy });
      else {
        // (as a whole it only goes one way at a time: down to close, or aside to the next)
        way ||= Math.abs(e.clientX - from.x) > Math.abs(e.clientY - from.y) ? "x" : "y";
        const f = fit(),
          go = way === "x" ? dx : dy,
          stop = way === "x" ? sides.every((b) => b.disabled) : at.y + go < f.y;
        at = { ...at, [way]: at[way] + go * (stop ? 0.25 : 1) };
        if (way === "y") at.b = 1 - Math.min(0.85, Math.max(0, at.y - f.y) / (innerHeight * 0.45));
      }
    } else {
      moved = 99;
      cancelAnimationFrame(raf);
      const o = [...down].find(([i]) => i !== e.pointerId)![1],
        was = Math.hypot(p.x - o.x, p.y - o.y),
        now = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      at = { ...at, x: at.x + dx / 2, y: at.y + dy / 2 };
      if (was > 0) at = closer((e.clientX + o.x) / 2, (e.clientY + o.y) / 2, Math.min(most(), Math.max(fit().s * 0.4, (at.s * now) / was)));
    }
    p.x = e.clientX;
    p.y = e.clientY;
    draw();
  });
  const up = (e: PointerEvent) => {
    if (!down.delete(e.pointerId) || !on || down.size) return;
    el.classList.remove("drag");
    if (moved < TAP) return;
    if (e.timeStamp - vel.t > 80) vel = { x: 0, y: 0, t: 0 }; // (it had come to rest under the finger)
    settle(e.type === "pointerup");
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!on) return;
    if (b) return b.dataset.by ? ask.step(+b.dataset.by) : ask.leave();
    // (a double click is one: the second half of it does nothing)
    const again = performance.now() < quiet;
    if (moved >= TAP || again || head.contains(e.target as Node)) return;
    quiet = performance.now() + 320;
    if (big()) go(fit(), 260);
    else if (e.target === im) go(kept(closer(e.clientX, e.clientY, near())), 260);
    else ask.leave();
  });
  el.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (!on) return;
      if (e.ctrlKey || e.metaKey) pinch(e.clientX, e.clientY, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.011));
      else if (big()) {
        cancelAnimationFrame(raf);
        const k = e.deltaMode ? 18 : 1,
          aside = e.shiftKey && !e.deltaX;
        at = kept({ ...at, x: at.x - (aside ? e.deltaY : e.deltaX) * k, y: at.y - (aside ? 0 : e.deltaY) * k });
        draw();
      }
    },
    { passive: false },
  );
  function pinch(x: number, y: number, by: number) {
    if (!on) return;
    cancelAnimationFrame(raf);
    clearTimeout(settling);
    at = closer(x, y, Math.min(most(), Math.max(fit().s * 0.4, at.s * by)));
    if (big()) at = kept(at);
    draw();
    settling = window.setTimeout(settle, 160);
  }
  addEventListener("resize", () => {
    if (!on) return;
    cancelAnimationFrame(raf);
    at = big() ? kept(at) : fit();
    draw();
  });

  return {
    get on() {
      return on;
    },
    get held() {
      return down.size > 0;
    },
    pinch,
    /** `by`: it comes after another one, from that side */
    open(p: Shown, more: { before: boolean; after: boolean }, by = 0) {
      const was = on && by;
      on = true;
      quiet = performance.now() + 350;
      sides[0].disabled = !more.before;
      sides[1].disabled = !more.after;
      for (const b of sides) b.hidden = !more.before && !more.after;
      if (was)
        return go({ ...at, x: at.x - by * 70, o: 0, b: 1 }, 110, () => {
          take(p);
          const f = fit();
          at = { ...f, x: f.x + by * 70, o: 0 };
          go(f, 200);
        });
      take(p);
      el.hidden = el.inert = false;
      at = place();
      draw();
      go(fit(), 280);
      el.focus({ preventScroll: true });
    },
    shut() {
      if (!on) return;
      on = false;
      down.clear();
      el.classList.remove("drag");
      el.inert = true; // (the map is theirs again at once)
      go(place(), 240, () => {
        el.hidden = true;
        im.removeAttribute("src");
      });
    },
    key(e: KeyboardEvent) {
      const c = [innerWidth / 2, (innerHeight + top()) / 2] as const,
        side = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (e.key === "Escape" || e.key === " ") ask.leave();
      else if (side && big()) go(kept({ ...at, x: at.x + side[0] * innerWidth * 0.3, y: at.y + side[1] * innerHeight * 0.3 }), 180);
      else if (side) side[0] && ask.step(-side[0]);
      else if (e.key === "+" || e.key === "=") go(kept(closer(...c, Math.min(most(), at.s * 1.5))), 180);
      else if (e.key === "-") go(kept(closer(...c, Math.max(fit().s, at.s / 1.5))), 180);
      else if (e.key === "0") go(fit(), 220);
      else if (e.key === "1") go(kept(closer(...c, 1)), 220);
      else return;
      e.preventDefault();
    },
  };
}
