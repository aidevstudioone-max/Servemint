import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useInView, useReducedMotion } from 'framer-motion'
import { IconCheck, IconMenu, IconClose } from './components/Icons.jsx'

const ease = [0.22, 1, 0.3, 1]
const rise = (d = 0) => ({ initial: { opacity: 0, y: 30 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.3 }, transition: { duration: 0.8, delay: d, ease } })
const Leaf = (p) => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M5 19c0-8 6-14 15-14 0 9-6 15-14 15" /><path d="M5 19l8-8" /></svg>)
const Arrow = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>)

function useCount(to, inView, dur = 1200) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!inView) return
    let raf, t0
    const step = (t) => { t0 ??= t; const p = Math.min(1, (t - t0) / dur); setV(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, inView, dur])
  return v
}
function Count({ to, prefix = '', suffix = '' }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  const v = useCount(to, inView)
  return <b ref={ref}>{prefix}{v.toLocaleString('en-IN')}{suffix}</b>
}

/* ------------------------------------------------------------------ nav */
const LINKS = [['#floor', 'Floor'], ['#menu', 'Features'], ['#speed', 'How it bills'], ['#pricing', 'Pricing']]
function Nav() {
  const [on, setOn] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => { const f = () => setOn(scrollY > 8); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  return (
    <header className={`nav ${on ? 'on' : ''}`}>
      <div className="wrap nav-in">
        <a href="#top" className="logo"><span className="logo-mark"><Leaf /></span>Servemint</a>
        <nav className="nav-links">{LINKS.map(([h, l]) => <a key={h} href={h}>{l}</a>)}</nav>
        <a href="app.html" className="btn btn-char nav-cta">Open the till <Arrow /></a>
        <button className="burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <IconClose /> : <IconMenu />}</button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div className="mnav" initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} style={{ overflow: 'hidden' }}>
            {LINKS.map(([h, l]) => <a key={h} href={h} onClick={() => setOpen(false)}>{l}</a>)}
            <a href="app.html">Open the till →</a>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

/* ------------------------------------------------------------------ hero */
const ORDERS = [
  { t: 'T4', items: ['2× Chicken Biryani', '1× Raita', '2× Masala Chai'], hot: false },
  { t: 'T9', items: ['1× Paneer Tikka', '2× Butter Naan', '1× Dal Makhani'], hot: true },
  { t: 'TA', items: ['3× Veg Momos', '1× Cold Coffee'], hot: false },
  { t: 'T2', items: ['1× Fish Curry', '2× Steamed Rice', '1× Lime Soda'], hot: false },
  { t: 'T7', items: ['2× Mutton Rogan Josh', '4× Tandoori Roti'], hot: true },
  { t: 'T1', items: ['1× Masala Dosa', '1× Filter Coffee'], hot: false },
  { t: 'T5', items: ['2× Hakka Noodles', '1× Chilli Paneer', '2× Coke'], hot: false }
]
const SLOTS = 4
const SLOT_W = 126

function Rail() {
  const still = useReducedMotion()
  const [head, setHead] = useState(SLOTS)
  const [count, setCount] = useState(128)
  useEffect(() => {
    if (still) return
    const id = setInterval(() => { setHead((h) => h + 1); setCount((c) => c + 1) }, 2600)
    return () => clearInterval(id)
  }, [still])
  const visible = Array.from({ length: SLOTS + 1 }, (_, i) => head - SLOTS - 1 + i + 1).filter((n) => n >= 0)
  return (
    <div className="pass">
      <div className="pass-head"><span>KITCHEN PASS · LIVE</span><span><b>●</b> {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></div>
      <div className="rail" />
      <div className="tickets">
        <AnimatePresence initial={false}>
          {visible.map((n) => {
            const o = ORDERS[n % ORDERS.length]
            const slot = head - n // 0 = newest
            if (slot > SLOTS) return null
            const served = slot === SLOTS
            return (
              <motion.div
                key={n}
                className={`ticket ${o.hot ? 'hot' : ''}`}
                initial={{ x: -170, rotate: -8, opacity: 0 }}
                animate={{ x: slot * SLOT_W, rotate: [0, 3, -2, 0][slot % 4], opacity: served ? 0.9 : 1, y: 0 }}
                exit={{ y: 240, rotate: 18, opacity: 0, transition: { duration: 0.7, ease: 'easeIn' } }}
                transition={{ type: 'spring', stiffness: 120, damping: 14 }}
                style={{ left: 6 }}
              >
                <div className="tno"><span>KOT #{(1040 + n).toString()}</span><span>{o.t}</span></div>
                <h5>{o.t === 'TA' ? 'Takeaway' : 'Table ' + o.t.slice(1)}</h5>
                {o.items.map((it) => <div key={it}>{it}</div>)}
                {served && <span className="done">SERVED</span>}
              </motion.div>
            )
          })}
        </AnimatePresence>
        <div className="steam" aria-hidden="true"><i /><i /><i /></div>
      </div>
      <div className="pass-foot">
        <div><b>{count}</b><span>orders tonight</span></div>
        <div><b>11 min</b><span>avg ticket time</span></div>
        <div><b>14/18</b><span>tables seated</span></div>
      </div>
    </div>
  )
}

function Hero() {
  return (
    <section id="top" className="hero">
      <div className="wrap hero-grid">
        <div>
          <motion.span className="kick" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><i />Restaurant point of sale</motion.span>
          <h1>
            <motion.span style={{ display: 'block' }} initial={{ opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}>Billing, tables</motion.span>
            <motion.span style={{ display: 'block' }} initial={{ opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1, ease }}>&amp; reports —</motion.span>
            <motion.span style={{ display: 'block' }} initial={{ opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.2, ease }}><span className="hl">running</span> <span className="mint">the floor.</span></motion.span>
          </h1>
          <motion.p className="hero-p" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
            Instant billing, live table status, reservations, inventory and daily reports — in one POS your staff will actually enjoy using on a packed Saturday night.
          </motion.p>
          <motion.div className="hero-cta" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, ease }}>
            <a href="app.html" className="btn btn-mint">Try the live demo <Arrow /></a>
            <a href="#floor" className="btn btn-ghost">See the floor</a>
          </motion.div>
          <motion.div className="hero-stats" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}>
            <div><Count to={3} suffix=" taps" /><span>from order to bill</span></div>
            <div><Count to={5} suffix="%" /><span>GST worked out for you</span></div>
            <div><b>Cash · UPI · Card</b><span>in one checkout</span></div>
          </motion.div>
        </div>
        <motion.div initial={{ opacity: 0, y: 40, rotate: 2 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 1, delay: 0.2, ease }}>
          <Rail />
        </motion.div>
      </div>
      <div className="dishes" aria-hidden="true">
        <div className="dishes-track">
          {[0, 1].map((k) => (
            <span key={k}>
              {['Chicken Biryani', 'Masala Chai', 'Paneer Tikka', 'Butter Naan', 'Veg Momos', 'Filter Coffee', 'Dal Makhani', 'Cold Coffee'].map((d) => <span key={d + k}>{d}<i>✦</i></span>)}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------- floor plan */
const TABLES = [
  ['T1', 2, 'sq'], ['T2', 4, ''], ['T3', 4, ''], ['T4', 6, 'sq'],
  ['T5', 2, ''], ['T6', 4, 'sq'], ['T7', 8, ''], ['T8', 4, ''],
  ['T9', 4, ''], ['T10', 2, 'sq'], ['T11', 6, ''], ['T12', 4, 'sq']
]
const START = ['busy', 'free', 'res', 'busy', 'free', 'busy', 'busy', 'free', 'res', 'free', 'busy', 'free']
function Floor() {
  const still = useReducedMotion()
  const [st, setSt] = useState(START)
  useEffect(() => {
    if (still) return
    const id = setInterval(() => {
      setSt((s) => {
        const n = [...s]
        const i = Math.floor(Math.random() * n.length)
        n[i] = n[i] === 'free' ? (Math.random() < 0.7 ? 'busy' : 'res') : n[i] === 'res' ? 'busy' : 'free'
        return n
      })
    }, 1700)
    return () => clearInterval(id)
  }, [still])
  const c = (k) => st.filter((x) => x === k).length
  const label = { free: 'Free', busy: 'Occupied', res: 'Reserved' }
  return (
    <section id="floor" className="sec">
      <div className="wrap floor-wrap">
        <motion.div {...rise()}>
          <span className="kick"><i />Live table status</span>
          <h2 className="big">Know every table, <em>right now.</em></h2>
          <p className="lede" style={{ marginTop: 20 }}>One floor plan for the whole room. Seat a party, the table turns red; settle the bill, it's green again. Reservations hold their table in butter-yellow so nobody double-books the window seat.</p>
          <div className="floor-counts">
            <div><b style={{ color: 'var(--mint-d)' }}>{c('free')}</b><span>Free</span></div>
            <div><b style={{ color: 'var(--tomato)' }}>{c('busy')}</b><span>Occupied</span></div>
            <div><b style={{ color: '#b98a10' }}>{c('res')}</b><span>Reserved</span></div>
          </div>
        </motion.div>
        <motion.div {...rise(0.1)}>
          <div className="floor">
            <div className="floor-grid">
              {TABLES.map(([name, seats, shape], i) => (
                <div key={name} className={`ftable ${shape} s-${st[i]}`} title={`${name} · ${seats} seats · ${label[st[i]]}`}>
                  <span className="chair c1" /><span className="chair c2" />{seats > 2 && <><span className="chair c3" /><span className="chair c4" /></>}
                  <div className="top">{name}<small>{seats} seats</small></div>
                </div>
              ))}
            </div>
            <div className="legend">
              <span><i style={{ background: 'var(--mint)' }} />Free</span>
              <span><i style={{ background: 'var(--tomato)' }} />Occupied</span>
              <span><i style={{ background: 'var(--butter)' }} />Reserved</span>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------- menu card */
const COURSES = [
  { name: 'Front of house', dishes: [
    { h: 'Fast POS billing', p: 'Tap to add, half or full portions, discounts, and checkout in seconds.', price: '3 taps', special: true },
    { h: 'Live table status', p: 'Free, occupied, reserved — on one floor plan, updated instantly.', price: 'live' },
    { h: 'Reservations', p: 'Take bookings, hold the table, never double-book a party again.', price: 'held' }
  ] },
  { name: 'Back office', dishes: [
    { h: 'Dashboard & daily reports', p: 'Revenue, bill count, payment mix and top sellers — the moment an order lands.', price: 'daily' },
    { h: 'Inventory & staff', p: 'Low-stock alerts, staff accounts and role-based access.', price: 'tracked' },
    { h: 'Ledger & regulars', p: 'Every bill and every regular customer, searchable in one place.', price: 'kept' }
  ] }
]
function MenuCard() {
  return (
    <section id="menu" className="sec menu-sec">
      <div className="wrap">
        <motion.div className="menu-card" initial={{ opacity: 0, y: 60, rotate: -1.5 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: 1, ease }}>
          <div className="menu-title">
            <h3>Today's menu</h3>
            <p>everything the floor needs, nothing it doesn't</p>
          </div>
          {COURSES.map((c, ci) => (
            <div key={c.name}>
              <div className="course">— {c.name} —</div>
              {c.dishes.map((d, i) => (
                <motion.div key={d.h} className="dish" initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, amount: 0.6 }} transition={{ duration: 0.6, delay: i * 0.08, ease }}>
                  <h4>{d.h}</h4><span className="dots" /><span className="price">{d.price}</span>
                  <p>{d.p}</p>
                  {d.special && <span className="special">chef's pick</span>}
                </motion.div>
              ))}
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ POS demo */
const POS_ITEMS = [['🍛', 'Chicken Biryani', 300], ['🧋', 'Masala Chai', 30], ['🫓', 'Butter Naan', 45], ['🍢', 'Paneer Tikka', 260]]
const SCRIPT = [0, 1, 1, 2]
function Speed() {
  const ref = useRef(null)
  const inView = useInView(ref, { amount: 0.4 })
  const still = useReducedMotion()
  const [k, setK] = useState(0) // 0..SCRIPT.length = adding, +1 = bill
  useEffect(() => {
    if (!inView || still) return
    const id = setInterval(() => setK((x) => (x + 1) % (SCRIPT.length + 3)), 1100)
    return () => clearInterval(id)
  }, [inView, still])
  const added = SCRIPT.slice(0, Math.min(k, SCRIPT.length))
  const lines = {}
  added.forEach((i) => { lines[i] = (lines[i] || 0) + 1 })
  const sub = Object.entries(lines).reduce((s, [i, q]) => s + POS_ITEMS[i][2] * q, 0)
  const total = Math.round(sub * 1.05)
  const tapping = k < SCRIPT.length ? SCRIPT[k] : -1
  const paying = k === SCRIPT.length + 1
  const done = k >= SCRIPT.length + 2
  const step = k < SCRIPT.length ? 0 : k === SCRIPT.length ? 1 : 2
  return (
    <section id="speed" className="sec" ref={ref}>
      <div className="wrap pos-wrap">
        <motion.div {...rise()}>
          <span className="kick"><i />How a bill happens</span>
          <h2 className="big">Order to bill <em>in three taps.</em></h2>
          <ol className="steps-list">
            {[['Tap the dishes', 'Half or full portions, quantities with a tap, the table picked from a list.'], ['Check the total', 'Discounts applied, CGST + SGST 5% worked out, rounded and clear.'], ['Take payment', 'Cash, UPI or card — the receipt and kitchen ticket print themselves.']].map(([h, p], i) => (
              <li key={h} className={step === i ? 'on' : ''}><b>{i + 1}</b><div><h4>{h}</h4><p>{p}</p></div></li>
            ))}
          </ol>
        </motion.div>
        <motion.div {...rise(0.1)}>
          <div className="pos">
            <div className="pos-items">
              {POS_ITEMS.map(([em, n, pr], i) => (
                <div key={n} className={`pitem ${tapping === i ? 'tap' : ''}`}><span className="em">{em}</span>{n}<small>₹{pr}</small></div>
              ))}
            </div>
            <div className="pcart">
              <h6>Table 4 · order</h6>
              <AnimatePresence>
                {Object.entries(lines).map(([i, q]) => (
                  <motion.div key={i} className="pline" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                    <span>{q}× {POS_ITEMS[i][1]}</span><span>₹{POS_ITEMS[i][2] * q}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
              {sub > 0 && <div className="pline" style={{ color: 'var(--ink-2)' }}><span>GST 5%</span><span>₹{total - sub}</span></div>}
              <div className="ptotal"><span>Total</span><span>₹{total}</span></div>
              <div className={`pbtn ${paying ? 'go' : ''}`}>{done ? '✓ Paid by UPI' : paying ? 'Processing…' : 'Checkout'}</div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------- live preview */
function Preview() {
  return (
    <section id="preview" className="sec" style={{ background: 'var(--cream-2)' }}>
      <div className="wrap">
        <motion.div {...rise()} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: 20, marginBottom: 40 }}>
          <div>
            <span className="kick"><i />Live, not a mock-up</span>
            <h2 className="big">The real till. <em>Go ahead, ring one up.</em></h2>
          </div>
          <a href="app.html" className="btn btn-char">Open full screen <Arrow /></a>
        </motion.div>
        <motion.div className="frame" initial={{ opacity: 0, y: 60 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: 1, ease }}>
          <div className="frame-bar"><i /><i /><i /><span style={{ marginLeft: 10 }}>servemint.thikaana.co/app · demo login admin / admin123</span></div>
          <iframe src="app.html" title="Servemint live demo" loading="lazy" />
        </motion.div>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------- pricing */
const PLANS = [
  { name: 'Single Counter', price: '₹1,999', unit: '/mo', desc: 'One till and a small menu.', features: ['1 billing counter', 'Tables & reservations', 'Daily sales reports', 'Email support'], cta: 'Try the demo', href: 'app.html' },
  { name: 'Full Restaurant', price: '₹4,499', unit: '/mo', desc: 'A full-service restaurant with a team.', features: ['Up to 4 billing counters', 'Everything in Single Counter', 'Inventory & staff management', 'Priority support'], cta: 'Try the demo', href: 'app.html', feat: true },
  { name: 'Multi-Location', price: 'Custom', unit: '', desc: 'Restaurant groups and chains.', features: ['Unlimited counters & locations', 'Everything in Full Restaurant', 'Cross-location reporting', 'Dedicated onboarding'], cta: 'Talk to us', href: 'https://thikaana.co/#contact' }
]
function Pricing() {
  return (
    <section id="pricing" className="sec">
      <div className="wrap">
        <motion.div className="board" {...rise()}>
          <h2 className="board-title">Today's specials</h2>
          <p className="board-sub">Every plan has the full POS, dashboard and staff accounts.</p>
          <div className="plans">
            {PLANS.map((p, i) => (
              <motion.div key={p.name} className={`plan ${p.feat ? 'feat' : ''}`} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.1, duration: 0.7, ease }}>
                {p.feat && <span className="chalk-badge">house favourite</span>}
                <h3>{p.name}</h3>
                <div className="pr">{p.price}<small>{p.unit}</small></div>
                <p>{p.desc}</p>
                <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
                <a href={p.href} className={`btn ${p.feat ? 'btn-mint' : 'btn-ghost'}`} style={p.feat ? {} : { boxShadow: 'inset 0 0 0 2px #f1efe6', color: '#f1efe6' }}>{p.cta}</a>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

function Cta() {
  return (
    <section className="sec cta">
      <div className="wrap">
        <motion.span className="sign" {...rise()}><i />OPEN NOW</motion.span>
        <motion.h2 {...rise(0.05)}>Kitchen's<br />open.</motion.h2>
        <motion.p {...rise(0.1)}>No sign-up, no setup. Walk straight into a working till, seat a table and ring up your first bill.</motion.p>
        <motion.div {...rise(0.15)}><a href="app.html" className="btn btn-char">Open the live demo <Arrow /></a></motion.div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-in">
          <a href="#top" className="logo"><span className="logo-mark"><Leaf /></span>Servemint</a>
          <nav>{LINKS.map(([h, l]) => <a key={h} href={h}>{l}</a>)}<a href="app.html">Live demo</a></nav>
        </div>
        <small>© 2026 Servemint. Demo product by ठिkaana — all data stays in your browser; no real orders are processed.</small>
      </div>
    </footer>
  )
}

export default function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Floor />
        <MenuCard />
        <Speed />
        <Preview />
        <Pricing />
        <Cta />
      </main>
      <Footer />
    </>
  )
}
