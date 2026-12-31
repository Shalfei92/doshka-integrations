// A tiny stand-in for the public Doshka API. It records every request, so the tests can check what was sent.
import { createServer } from "node:http";

export const KEY = "dk_test";

export async function mockApi() {
  const calls = [];
  const board = {
    id: "b1", title: "Plan",
    elements: [
      { id: "e1", type: "rectangle", sticker: "yellow", text: "Buy milk", x: 0, y: 0, width: 200, height: 200 },
      { id: "e2", type: "ellipse", label: "Start", x: 300, y: 0, width: 120, height: 60 },
      { id: "t2", type: "text", text: "Start", containerId: "e2", x: 310, y: 10, width: 50, height: 20 },
      { id: "a1", type: "arrow", from: "e2", to: "e1", x: 0, y: 0, width: 10, height: 10 },
    ],
  };
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : undefined;
    const path = req.url.replace("/api/v1", "");
    calls.push({ method: req.method, path, body, agent: req.headers["user-agent"] });
    const reply = (status, data) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
    if (req.headers.authorization !== `Bearer ${KEY}`) return reply(401, { error: "Bad key" });
    const at = `${req.method} ${path}`;
    if (at === "GET /me") return reply(200, { id: "u1", email: "user@example.com", name: "Test" });
    if (at === "GET /boards") return reply(200, { boards: [{ id: "b1", title: "Plan", orgId: null, created: 0 }] });
    if (at === "POST /boards") return reply(200, { id: "b2", title: body.title });
    if (at === "GET /boards/b1") return reply(200, board);
    if (at === "PATCH /boards/b1") return reply(200, { id: "b1", title: body.title });
    if (at === "POST /boards/b1/stickers") return reply(200, { created: body.stickers.map((_, i) => `s${i}`) });
    if (at === "POST /boards/b1/elements") return reply(201, { created: body.elements.map((e, i) => ({ id: `n${i}`, type: e.type, ...(e.ref ? { ref: e.ref } : {}) })) });
    if (at === "PATCH /boards/b1/elements/e1") return reply(200, { id: "e1", type: "sticker", version: 2 });
    if (at === "PATCH /boards/b1/elements/locked") return reply(409, { error: "Locked" });
    if (at === "DELETE /boards/b1/elements/e1") return reply(200, { ok: true });
    if (at === "GET /webhooks") return reply(200, { webhooks: [] });
    if (at === "POST /webhooks") return reply(200, { id: "w1", secret: "whsec", ...body });
    if (at === "DELETE /webhooks/w1") return reply(200, { ok: true });
    reply(404, { error: "Not found" });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise((done) => server.close(done)) };
}
