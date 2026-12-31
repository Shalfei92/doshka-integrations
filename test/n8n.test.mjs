import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { KEY, mockApi } from "./mock-api.mjs";

const require = createRequire(import.meta.url);
const { Doshka } = require("../n8n-nodes-doshka/nodes/Doshka/Doshka.node.js");
const { DoshkaTrigger } = require("../n8n-nodes-doshka/nodes/DoshkaTrigger/DoshkaTrigger.node.js");
const { DoshkaApi } = require("../n8n-nodes-doshka/credentials/DoshkaApi.credentials.js");
let api;
before(async () => { api = await mockApi(); });
after(() => api.close());

/** The part of the n8n execution context that the nodes use. `params` may be a function of the item index. */
function context({ params = {}, items = [{ json: {} }], continueOnFail = false, staticData = {}, extra = {} }) {
  return {
    getInputData: () => items,
    getNodeParameter: (name, i, fallback) => { const v = (typeof params === "function" ? params(i) : params)[name]; return v === undefined ? (Array.isArray(i) ? i : fallback) : v; },
    getCredentials: async () => ({ apiKey: KEY, baseUrl: `${api.url}/` }),
    getNode: () => ({ name: "Doshka" }),
    continueOnFail: () => continueOnFail,
    getWorkflowStaticData: () => staticData,
    getNodeWebhookUrl: () => "https://n8n.example.com/webhook/1",
    helpers: {
      async httpRequestWithAuthentication(_type, { method, url, body }) {
        const res = await fetch(url, { method, headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw Object.assign(new Error(res.statusText), { httpCode: String(res.status), response: { status: res.status, body: data } });
        return data;
      },
    },
    ...extra,
  };
}

test("package.json lists files that exist", () => {
  const root = new URL("../n8n-nodes-doshka/", import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  for (const file of [...pkg.n8n.nodes, ...pkg.n8n.credentials]) assert.ok(existsSync(new URL(file, root)), file);
  assert.equal(new DoshkaApi().name, new Doshka().description.credentials[0].name);
});

test("sticky notes: 250 items go out as three requests, order and links are kept", async () => {
  const items = Array.from({ length: 250 }, (_, i) => ({ json: { i } }));
  const params = (i) => ({ resource: "sticker", operation: "add", boardId: "b1", text: `Note ${i}`, color: "green", stickerFields: {} });
  const start = api.calls.length;
  const [out] = await new Doshka().execute.call(context({ items, params }));
  assert.deepEqual(api.calls.slice(start).map((c) => c.body.stickers.length), [100, 100, 50]);
  assert.equal(out.length, 250);
  assert.deepEqual(out[249].pairedItem, { item: 249 });
  assert.equal(out[249].json.text, "Note 249");
  assert.equal(out[0].json.boardUrl, `${api.url}/#/b/b1`);
});

test("diagram: accepts JSON text, rejects anything that is not an array", async () => {
  const base = { resource: "diagram", operation: "draw", boardId: "b1", layout: "down" };
  const [out] = await new Doshka().execute.call(context({ params: { ...base, elements: '[{"type":"ellipse","ref":"a"}]' } }));
  assert.equal(out[0].json.created[0].ref, "a");
  assert.equal(api.calls.at(-1).body.layout, "down");
  await assert.rejects(new Doshka().execute.call(context({ params: { ...base, elements: "{}" } })), /must be a JSON array/);
});

test("continueOnFail turns an API error into an item with a readable message", async () => {
  const params = { resource: "element", operation: "update", boardId: "b1", elementId: "locked", updateFields: { text: "x" } };
  const [out] = await new Doshka().execute.call(context({ params, continueOnFail: true }));
  assert.match(out[0].json.error, /Locked/);
});

test("trigger: subscribes, checks the signature, splits items, unsubscribes", async () => {
  const trigger = new DoshkaTrigger();
  const staticData = {};
  const params = { boardId: "b1", events: ["sticker.created"], split: true };
  const hooks = trigger.webhookMethods.default;
  assert.equal(await hooks.checkExists.call(context({ params, staticData })), false);
  assert.equal(await hooks.create.call(context({ params, staticData })), true);
  assert.deepEqual(staticData, { webhookId: "w1", secret: "whsec" });

  const receive = async (body, secret) => {
    const rawBody = Buffer.from(JSON.stringify(body));
    let status = 200;
    const res = { status(code) { status = code; return this; }, json() {} };
    const headers = { "x-doshka-signature": `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}` };
    const result = await trigger.webhook.call(context({ params, staticData, extra: { getRequestObject: () => ({ rawBody, headers }), getResponseObject: () => res, getBodyData: () => body } }));
    return { status, result };
  };
  const event = { event: "sticker.created", boardId: "b1", title: "Plan", items: [{ id: "s1", text: "One" }, { id: "s2", text: "Two" }] };
  const good = await receive(event, "whsec");
  assert.deepEqual(good.result.workflowData[0].map((i) => i.json.text), ["One", "Two"]);
  assert.equal((await receive(event, "forged")).status, 401);
  assert.deepEqual((await receive({ ...event, event: "comment.added" }, "whsec")).result, {});

  assert.equal(await hooks.delete.call(context({ params, staticData })), true);
  assert.deepEqual(staticData, {});
});
