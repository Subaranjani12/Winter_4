import { useCallback, useEffect, useRef, useState } from "react";
import { api, isDemo } from "./api.js";

const ITEMS = ["blanket", "jacket", "sweater", "shawl"];
const ICONS = { blanket: "🛏️", jacket: "🧥", sweater: "🧶", shawl: "🧣" };
const DONE = {
  addStock: "Donation added", addNeed: "Request posted", claim: "Pickup claimed",
  changeNeed: "Request updated", deliver: "Marked as delivered", cancel: "Pickup released",
};

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [tab, setTab] = useState("needs");

  const refresh = useCallback(() => api().then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  async function act(body) {
    setBusy(true); setError("");
    try {
      setData(await api(body));
      setModal(null); setToast(DONE[body.action]);
    } catch (e) { setError(e.message); refresh(); }
    finally { setBusy(false); }
  }
  const open = (m) => { setError(""); setModal(m); };

  if (!data) return <p className="loading">{error || "Loading..."}</p>;
  const of = (t) => data.filter((x) => x.type === t);
  const byPlace = (a, b) => a.place.localeCompare(b.place) || a.id.localeCompare(b.id);
  const stock = of("stock").sort(byPlace), needs = of("need").sort(byPlace), pickups = of("pickup");
  const active = pickups.filter((p) => p.status === "claimed");
  const delivered = pickups.filter((p) => p.status === "delivered");
  const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
  const need = needs.find((n) => n.id === modal?.id);

  const panel = (key, title, hint, action, children) => (
    <section className={`panel ${tab === key ? "show" : ""}`}>
      <div className="panel-head">
        <div><h2>{title}</h2><p>{hint}</p></div>
        {action}
      </div>
      <div className="list">{children}</div>
    </section>
  );

  return (
    <>
      <header className="hero">
        <div className="wrap hero-in">
          <div>
            <div className="brand">Blanket Run<span>Team Winter 4</span>{isDemo && <span>Demo mode</span>}</div>
            <h1>Nobody should sleep cold this winter</h1>
            <p>Find donated warm clothes, see which shelters need them, and carry them across.</p>
          </div>
          <dl className="stats">
            <Stat n={sum(stock, (s) => s.available)} label="Ready to collect" />
            <Stat n={sum(needs, (n) => Math.max(n.open, 0))} label="Still needed" />
            <Stat n={sum(active, (p) => p.qty)} label="On the way" />
            <Stat n={sum(delivered, (p) => p.qty)} label="Delivered" />
          </dl>
        </div>
        <div className="weave" aria-hidden="true" />
      </header>

      <main className="wrap">
        {error && !modal && (
          <div className="error" role="alert">{error}<button onClick={() => setError("")}>Dismiss</button></div>
        )}
        <nav className="tabs">
          {[["stock", "Donations"], ["needs", "Shelters"], ["pickups", `Pickups (${active.length})`]].map(([k, l]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>
        <div className="grid">
          {panel("stock", "Donations", "What each collection point has",
            <button className="btn soft" onClick={() => open({ kind: "stock" })}>Add donation</button>,
            stock.length ? stock.map((s) => (
              <article className={`card line ${s.available ? "" : "dim"}`} key={s.id}>
                <span className="icon" aria-hidden="true">{ICONS[s.item] || "📦"}</span>
                <div className="grow"><h3>{s.place}</h3><p className="cap">{s.item}</p></div>
                <div className="count"><b>{s.available}</b><small>{s.available ? "left" : "none left"}</small></div>
              </article>
            )) : <Empty>No donations yet. Add what a collection point has.</Empty>
          )}

          {panel("needs", "Shelters", "What shelters have asked for",
            <button className="btn soft" onClick={() => open({ kind: "need" })}>Add request</button>,
            needs.length ? needs.map((n) => {
              const has = stock.some((s) => s.item === n.item && s.available > 0);
              const claimed = sum(active.filter((p) => p.needId === n.id), (p) => p.qty);
              const total = Math.max(n.needed, n.received + claimed, 1);
              return (
                <article className="card" key={n.id}>
                  <div className="line">
                    <span className="icon" aria-hidden="true">{ICONS[n.item] || "📦"}</span>
                    <div className="grow"><h3>{n.place}</h3><p>Needs {n.needed} × {n.item}</p></div>
                  </div>
                  <div className="bar" aria-hidden="true">
                    <i className="got" style={{ width: `${(n.received / total) * 100}%` }} />
                    <i className="way" style={{ width: `${(claimed / total) * 100}%` }} />
                  </div>
                  <div className="legend">
                    <span><b>{n.received}</b>Delivered</span><span><b>{claimed}</b>On the way</span><span><b>{Math.max(n.open, 0)}</b>Open</span>
                  </div>
                  <div className="actions">
                    <button className="btn" disabled={busy || n.open <= 0 || !has} onClick={() => open({ kind: "claim", id: n.id })}>
                      {n.open <= 0 ? "Fully claimed" : has ? "Claim pickup" : "No stock yet"}
                    </button>
                    <button className="btn soft" onClick={() => open({ kind: "edit", id: n.id })}>Change need</button>
                  </div>
                </article>
              );
            }) : <Empty>No requests yet. Add what a shelter needs.</Empty>
          )}

          {panel("pickups", "Pickups", "What volunteers are carrying", null,
            <>
              {!active.length && <Empty>No active pickups. Claim one from a shelter request.</Empty>}
              {active.map((p) => {
                const over = -(needs.find((n) => n.id === p.needId)?.open ?? 0);
                return (
                  <article className="card" key={p.id}>
                    <div className="line">
                      <span className="avatar" aria-hidden="true">{p.volunteer[0].toUpperCase()}</span>
                      <div className="grow"><h3>{p.qty} × {p.item}</h3><p>Claimed by {p.volunteer}</p></div>
                    </div>
                    <ol className="route"><li>{p.from}</li><li>{p.to}</li></ol>
                    {over > 0 && <div className="warn">This shelter's needs changed: {over} more claimed than it now wants. Check before you drive.</div>}
                    <div className="actions">
                      <button className="btn" disabled={busy} onClick={() => act({ action: "deliver", pickupId: p.id })}>Mark delivered</button>
                      <button className="btn soft" disabled={busy} onClick={() => act({ action: "cancel", pickupId: p.id })}>Release</button>
                    </div>
                  </article>
                );
              })}
              {delivered.map((p) => (
                <article className="card delivered" key={p.id}>
                  <span aria-hidden="true">✓</span>
                  <p>{p.volunteer} delivered {p.qty} × {p.item} to {p.to}</p>
                </article>
              ))}
            </>
          )}
        </div>
      </main>

      <footer className="team">
        <div className="weave" aria-hidden="true" />
        <div className="wrap team-in">
          <div>
            <h2>Built by Team Winter 4</h2>
          </div>
          <ul>
            {["Subaranjani", "Sowmiya", "Savitha", "Dharshini"].map((m) => (
              <li key={m}><span aria-hidden="true">{m[0]}</span>{m}</li>
            ))}
          </ul>
        </div>
      </footer>

      {modal && (
        <Modal onClose={() => setModal(null)}
          title={{ stock: "Add a donation", need: "Add a shelter request", claim: `Claim a pickup for ${need?.place}`, edit: `Change need for ${need?.place}` }[modal.kind]}>
          {error && <div className="error" role="alert">{error}</div>}
          {modal.kind === "stock" && <AddForm label="Collection point" placeholder="e.g. College main gate" button="Add donation" busy={busy} onSubmit={(v) => act({ action: "addStock", ...v })} />}
          {modal.kind === "need" && <AddForm label="Shelter name" placeholder="e.g. Anbu Illam shelter" button="Post request" busy={busy} onSubmit={(v) => act({ action: "addNeed", ...v })} />}
          {modal.kind === "claim" && need && <ClaimForm need={need} stock={stock.filter((s) => s.item === need.item && s.available > 0)} busy={busy} act={act} />}
          {modal.kind === "edit" && need && <EditForm need={need} busy={busy} act={act} />}
        </Modal>
      )}
      <div className={`toast ${toast ? "on" : ""}`} role="status">{toast}</div>
    </>
  );
}

const Stat = ({ n, label }) => <div><dt>{label}</dt><dd>{n}</dd></div>;
const Empty = ({ children }) => <p className="empty">{children}</p>;

function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {children}
    </dialog>
  );
}

function AddForm({ label, placeholder, button, busy, onSubmit }) {
  const [place, setPlace] = useState("");
  const [item, setItem] = useState(ITEMS[0]);
  const [qty, setQty] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ place: place.trim(), item, qty: Number(qty) }); }}>
      <label>{label}<input autoFocus required maxLength={100} pattern=".*\S.*" placeholder={placeholder} value={place} onChange={(e) => setPlace(e.target.value)} /></label>
      <label>Item<select value={item} onChange={(e) => setItem(e.target.value)}>{ITEMS.map((i) => <option key={i} value={i}>{ICONS[i]} {i}</option>)}</select></label>
      <label>Quantity<input type="number" required min="1" max="100000" placeholder="e.g. 20" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
      <button className="btn wide" disabled={busy}>{button}</button>
    </form>
  );
}

function ClaimForm({ need, stock, busy, act }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState(stock[0]?.id);
  const [qty, setQty] = useState("");
  const stockId = stock.some((s) => s.id === from) ? from : stock[0]?.id;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (stockId) act({ action: "claim", needId: need.id, stockId, qty: Number(qty), volunteer: name.trim() }); }}>
      <label>Your name<input autoFocus required maxLength={100} pattern=".*\S.*" placeholder="e.g. Priya" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Collect from<select value={stockId} onChange={(e) => setFrom(e.target.value)}>
        {stock.map((s) => <option key={s.id} value={s.id}>{s.place} ({s.available} left)</option>)}
      </select></label>
      <label>How many {need.item}s? ({Math.max(need.open, 0)} open)<input type="number" required min="1" max="100000" placeholder="e.g. 10" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
      <button className="btn wide" disabled={busy}>Confirm claim</button>
    </form>
  );
}

function EditForm({ need, busy, act }) {
  const [qty, setQty] = useState(String(need.needed));
  return (
    <form onSubmit={(e) => { e.preventDefault(); act({ action: "changeNeed", needId: need.id, needed: Number(qty) }); }}>
      <label>How many does the shelter need in total?<input autoFocus type="number" required min="0" max="100000" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
      <button className="btn wide" disabled={busy}>Save new total</button>
    </form>
  );
}
