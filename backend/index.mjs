// Blanket Run backend: one Lambda function behind a Function URL.
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient, ScanCommand, GetCommand, PutCommand, TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "node:crypto";

const TABLE = process.env.TABLE_NAME || "BlanketRun";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({
  ...(process.env.DDB_ENDPOINT && { endpoint: process.env.DDB_ENDPOINT }),
}));

class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const text = (v, name) => {
  if (typeof v !== "string" || !v.trim() || v.length > 100) throw new UserError(`Enter a valid ${name}`);
  return v.trim();
};
const num = (v, name, min = 1) => {
  if (!Number.isInteger(v) || v < min || v > 100000) throw new UserError(`${name} must be a whole number, at least ${min}`);
  return v;
};
const get = async (id, type) => {
  const { Item } = await db.send(new GetCommand({ TableName: TABLE, Key: { id: text(id, "id") }, ConsistentRead: true }));
  if (!Item || Item.type !== type) throw new UserError(`That ${type} no longer exists`, 404);
  return Item;
};

async function list() {
  const items = []; let key;
  do {
    const r = await db.send(new ScanCommand({ TableName: TABLE, ExclusiveStartKey: key, ConsistentRead: true }));
    items.push(...r.Items); key = r.LastEvaluatedKey;
  } while (key);
  return items;
}

const actions = {
  async addStock(b) {
    await db.send(new PutCommand({ TableName: TABLE, Item: {
      id: randomUUID(), type: "stock", place: text(b.place, "collection point"),
      item: text(b.item, "item").toLowerCase(), available: num(b.qty, "Quantity"),
    }}));
  },

  async addNeed(b) {
    const qty = num(b.qty, "Quantity");
    await db.send(new PutCommand({ TableName: TABLE, Item: {
      id: randomUUID(), type: "need", place: text(b.place, "shelter"),
      item: text(b.item, "item").toLowerCase(), needed: qty, open: qty, received: 0,
    }}));
  },

  // All three writes succeed together or none do.
  async claim(b) {
    const qty = num(b.qty, "Quantity");
    const volunteer = text(b.volunteer, "name");
    const [stock, need] = await Promise.all([get(b.stockId, "stock"), get(b.needId, "need")]);
    if (stock.item !== need.item) throw new UserError("That shelter didn't ask for this item");
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Update: { TableName: TABLE, Key: { id: stock.id },
        UpdateExpression: "SET available = available - :q",
        ConditionExpression: "available >= :q",
        ExpressionAttributeValues: { ":q": qty } } },
      { Update: { TableName: TABLE, Key: { id: need.id },
        UpdateExpression: "SET #o = #o - :q",
        ConditionExpression: "#o >= :q",
        ExpressionAttributeNames: { "#o": "open" },
        ExpressionAttributeValues: { ":q": qty } } },
      { Put: { TableName: TABLE, Item: {
        id: randomUUID(), type: "pickup", status: "claimed", volunteer, qty,
        item: stock.item, stockId: stock.id, needId: need.id,
        from: stock.place, to: need.place } } },
    ]}));
  },

  async deliver(b) {
    const p = await get(b.pickupId, "pickup");
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Update: finish(p.id, "delivered") },
      { Update: { TableName: TABLE, Key: { id: p.needId },
        UpdateExpression: "SET received = received + :q",
        ExpressionAttributeValues: { ":q": p.qty } } },
    ]}));
  },

  async cancel(b) {
    const p = await get(b.pickupId, "pickup");
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Update: finish(p.id, "cancelled") },
      { Update: { TableName: TABLE, Key: { id: p.stockId },
        UpdateExpression: "SET available = available + :q",
        ExpressionAttributeValues: { ":q": p.qty } } },
      { Update: { TableName: TABLE, Key: { id: p.needId },
        UpdateExpression: "SET #o = #o + :q",
        ExpressionAttributeNames: { "#o": "open" },
        ExpressionAttributeValues: { ":q": p.qty } } },
    ]}));
  },

  // `open` moves by the same amount as `needed`. It goes negative if the
  // shelter now wants less than volunteers have already claimed.
  async changeNeed(b) {
    const next = num(b.needed, "Needed", 0);
    const need = await get(b.needId, "need");
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Update: { TableName: TABLE, Key: { id: need.id },
        UpdateExpression: "SET needed = :n, #o = #o + :d",
        ConditionExpression: "needed = :old",
        ExpressionAttributeNames: { "#o": "open" },
        ExpressionAttributeValues: { ":n": next, ":d": next - need.needed, ":old": need.needed } } },
    ]}));
  },
};

function finish(id, status) {
  return { TableName: TABLE, Key: { id },
    UpdateExpression: "SET #s = :new",
    ConditionExpression: "#s = :claimed",
    ExpressionAttributeNames: { "#s": "status" },
    ExpressionAttributeValues: { ":new": status, ":claimed": "claimed" } };
}

const reply = (statusCode, body) => ({
  statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

export const handler = async (event) => {
  try {
    const method = event.requestContext?.http?.method;
    if (method === "GET") return reply(200, await list());
    if (method !== "POST") return reply(405, { error: "Method not allowed" });
    let b;
    try {
      b = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body);
    } catch { throw new UserError("Invalid request"); }
    if (!b || !Object.hasOwn(actions, b.action)) throw new UserError("Unknown action");
    await actions[b.action](b);
    return reply(200, await list());
  } catch (e) {
    if (e instanceof UserError) return reply(e.status, { error: e.message });
    if (e.name === "TransactionCanceledException" || e.name === "TransactionInProgressException")
      return reply(409, { error: "Someone else just updated this. Check the new numbers and try again." });
    console.error(e);
    return reply(500, { error: "Server error. Check the Lambda logs." });
  }
};
