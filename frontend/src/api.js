const URL_ = (window.API_URL || "").trim();
export const isDemo = !URL_;

async function remote(body) {
  const res = await fetch(URL_, body
    ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : {});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

// Demo mode: same rules as the Lambda, stored in this browser only.
const KEY = "blanket-run-demo";
const id = () => Math.random().toString(36).slice(2);
const seed = () => [
  { id: "s1", type: "stock", place: "College main gate", item: "blanket", available: 40 },
  { id: "s2", type: "stock", place: "Bus stand booth", item: "jacket", available: 25 },
  { id: "n1", type: "need", place: "Anbu Illam shelter", item: "blanket", needed: 30, open: 30, received: 0 },
  { id: "n2", type: "need", place: "Railway night shelter", item: "jacket", needed: 15, open: 15, received: 0 },
];
let memory;
const load = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return memory || seed(); }
};
const save = (d) => {
  memory = d;
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {}
  return d;
};

async function demo(b) {
  const d = load();
  if (!b) return d;
  const find = (i) => d.find((x) => x.id === i);
  const item = (b.item || "").trim().toLowerCase();
  if (b.action === "addStock") d.push({ id: id(), type: "stock", place: b.place, item, available: b.qty });
  if (b.action === "addNeed") d.push({ id: id(), type: "need", place: b.place, item, needed: b.qty, open: b.qty, received: 0 });
  if (b.action === "claim") {
    const s = find(b.stockId), n = find(b.needId);
    if (s.available < b.qty || n.open < b.qty) throw new Error("Not that many left. Check the numbers and try again.");
    s.available -= b.qty; n.open -= b.qty;
    d.push({ id: id(), type: "pickup", status: "claimed", volunteer: b.volunteer, qty: b.qty,
      item: s.item, stockId: s.id, needId: n.id, from: s.place, to: n.place });
  }
  if (b.action === "deliver" || b.action === "cancel") {
    const p = find(b.pickupId), n = find(p.needId);
    if (p.status !== "claimed") throw new Error("This pickup is already closed.");
    if (b.action === "deliver") { p.status = "delivered"; n.received += p.qty; }
    else { p.status = "cancelled"; find(p.stockId).available += p.qty; n.open += p.qty; }
  }
  if (b.action === "changeNeed") {
    const n = find(b.needId);
    n.open += b.needed - n.needed; n.needed = b.needed;
  }
  return save(d);
}

export const api = isDemo ? demo : remote;
