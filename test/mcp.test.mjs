import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KEY, mockApi } from "./mock-api.mjs";

const FILE = fileURLToPath(new URL("../mcp/doshka-mcp.mjs", import.meta.url));
const PACKAGE = JSON.parse(readFileSync(new URL("../mcp/package.json", import.meta.url), "utf8"));
let api;
before(async () => { api = await mockApi(); });
after(() => api.close());

/** Starts the server as an MCP client would and talks to it over stdio. */
function client(key = KEY) {
  const proc = spawn(process.execPath, [FILE], { env: { ...process.env, DOSHKA_API_KEY: key, DOSHKA_URL: api.url }, stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map();
  let buffer = "", id = 0;
  proc.stdout.setEncoding("utf8").on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) { const msg = JSON.parse(line); waiting.get(msg.id)?.(msg); waiting.delete(msg.id); }
  });
  const raw = (text) => proc.stdin.write(`${text}\n`);
  const request = (method, params) => new Promise((done) => { waiting.set(++id, done); raw(JSON.stringify({ jsonrpc: "2.0", id, method, params })); });
  const call = async (name, args = {}) => (await request("tools/call", { name, arguments: args })).result;
  const onNull = () => new Promise((done) => waiting.set(null, done));
  return { request, call, raw, onNull, close: () => proc.stdin.end() };
}

test("initialize: agrees on a protocol version and reports the package version", async () => {
  const c = client();
  const old = await c.request("initialize", { protocolVersion: "2024-11-05" });
  assert.equal(old.result.protocolVersion, "2024-11-05");
  assert.equal(old.result.serverInfo.version, PACKAGE.version);
  const unknown = await c.request("initialize", { protocolVersion: "1999-01-01" });
  assert.equal(unknown.result.protocolVersion, "2025-06-18");
  c.close();
});

test("tools/list: every tool has a schema, only delete_element is destructive", async () => {
  const c = client();
  const { tools } = (await c.request("tools/list")).result;
  assert.deepEqual(tools.map((t) => t.name), ["list_boards", "create_board", "get_board", "rename_board", "add_stickers", "draw_diagram", "update_element", "delete_element"]);
  for (const t of tools) { assert.equal(t.inputSchema.type, "object"); assert.ok(t.description); assert.equal(t.run, undefined); }
  assert.deepEqual(tools.filter((t) => t.annotations.destructiveHint).map((t) => t.name), ["delete_element"]);
  c.close();
});

test("tools call the API with the user's key and return readable text", async () => {
  const c = client();
  assert.match((await c.call("list_boards")).content[0].text, /b1 \| "Plan"/);
  const read = (await c.call("get_board", { board_id: "b1" })).content[0].text;
  assert.match(read, /3 elements/); // the label inside a shape is not listed as a separate element
  assert.match(read, /sticker yellow \| "Buy milk"/);
  assert.match(read, /arrow e2 → e1/);
  await c.call("add_stickers", { board_id: "b1", stickers: [{ text: "One" }, { text: "Two", color: "blue" }] });
  const sent = api.calls.at(-1);
  assert.equal(sent.path, "/boards/b1/stickers");
  assert.equal(sent.body.stickers[1].color, "blue");
  assert.equal(sent.agent, `doshka-mcp/${PACKAGE.version}`);
  c.close();
});

test("draw_diagram: refs come back with ids, the layout falls back to 'right'", async () => {
  const c = client();
  const elements = [{ type: "ellipse", ref: "a", text: "Start" }, { type: "rectangle", ref: "b", text: "Work" }, { type: "arrow", from: "a", to: "b" }];
  const drawn = await c.call("draw_diagram", { board_id: "b1", elements, layout: "sideways" });
  assert.match(drawn.content[0].text, /a → n0 \(ellipse\)/);
  assert.equal(api.calls.at(-1).body.layout, "right");
  c.close();
});

test("API errors are returned to the assistant with a hint", async () => {
  const wrong = client("dk_wrong");
  const denied = await wrong.call("list_boards");
  assert.equal(denied.isError, true);
  assert.match(denied.content[0].text, /401.*API key is missing, wrong or deleted/);
  wrong.close();
  const c = client();
  const locked = await c.call("update_element", { board_id: "b1", element_id: "locked", text: "x" });
  assert.match(locked.content[0].text, /409.*unlock it in Doshka first/);
  c.close();
  const none = client("");
  assert.match((await none.call("list_boards")).content[0].text, /DOSHKA_API_KEY is not set/);
  none.close();
});

test("protocol errors: unknown method, unknown tool, broken JSON", async () => {
  const c = client();
  assert.equal((await c.request("no/such")).error.code, -32601);
  assert.equal((await c.request("tools/call", { name: "nope" })).error.code, -32602);
  const broken = c.onNull();
  c.raw("{not json");
  assert.equal((await broken).error.code, -32700);
  c.close();
});

test("--check tests the key", async () => {
  const run = (key) => new Promise((done) => execFile(process.execPath, [FILE, "--check"], { env: { ...process.env, DOSHKA_API_KEY: key, DOSHKA_URL: api.url } }, (err, out) => done({ code: err?.code ?? 0, out })));
  const good = await run(KEY);
  assert.equal(good.code, 0);
  assert.match(good.out, /OK: key of Test, 1 boards/);
  assert.equal((await run("dk_wrong")).code, 1);
});
