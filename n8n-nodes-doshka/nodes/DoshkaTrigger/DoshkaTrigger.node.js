// "Doshka Trigger" node for n8n: starts a workflow on board events (Doshka webhooks).
// When the workflow is activated, n8n subscribes by itself (POST /api/v1/webhooks with its webhook address and the chosen
// events) and keeps the signing secret in the node's static data; when it is deactivated, n8n unsubscribes.
// Every message is checked against X-Doshka-Signature (HMAC-SHA256 of the body); anything else gets 401.
"use strict";

const { createHmac, timingSafeEqual } = require("node:crypto");
const { EVENTS, api, getBoards, boardLink } = require("../shared");

const EVENT_OPTIONS = [
  { name: "Board Changed (Summary)", value: "board.changed", description: "How many elements were added, edited and deleted, and by whom" },
  { name: "Comment Added", value: "comment.added", description: "A new comment or reply" },
  { name: "Sticky Note Created", value: "sticker.created" },
  { name: "Sticky Note Deleted", value: "sticker.deleted" },
  { name: "Sticky Note Updated", value: "sticker.updated", description: "Text, colour or position changed" },
];

class DoshkaTrigger {
  constructor() {
    this.description = {
      displayName: "Doshka Trigger",
      name: "doshkaTrigger",
      icon: "file:doshka.svg",
      group: ["trigger"],
      version: 1,
      subtitle: '={{$parameter["events"].join(", ")}}',
      description: "Starts the workflow when sticky notes or comments change on a Doshka board",
      defaults: { name: "Doshka Trigger" },
      inputs: [],
      outputs: ["main"],
      credentials: [{ name: "doshkaApi", required: true }],
      webhooks: [{ name: "default", httpMethod: "POST", responseMode: "onReceived", path: "webhook" }],
      properties: [
        {
          displayName: "Board Name or ID",
          name: "boardId",
          type: "options",
          typeOptions: { loadOptionsMethod: "getBoards" },
          required: true,
          default: "",
          description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
        },
        {
          displayName: "Events",
          name: "events",
          type: "multiOptions",
          options: EVENT_OPTIONS,
          required: true,
          default: ["sticker.created"],
        },
        {
          displayName: "Split Into Items",
          name: "split",
          type: "boolean",
          default: true,
          description: "Whether to output one item per sticky note or comment (changes within 5 seconds arrive together)",
        },
        {
          displayName: "Doshka must be able to reach this n8n: the webhook address has to be public https on port 443. Changes made through the Doshka API do not start the trigger.",
          name: "notice",
          type: "notice",
          default: "",
        },
      ],
    };
    this.methods = { loadOptions: { getBoards } };
    this.webhookMethods = {
      default: {
        async checkExists() {
          const data = this.getWorkflowStaticData("node");
          if (!data.webhookId) return false;
          const url = this.getNodeWebhookUrl("default");
          const { webhooks } = await api(this, "GET", "/webhooks");
          const hook = webhooks.find((h) => h.id === data.webhookId);
          const events = [...this.getNodeParameter("events", [])].sort().join();
          if (hook && hook.active !== false && hook.url === url && hook.boardId === this.getNodeParameter("boardId") && [...(hook.events ?? [])].sort().join() === events) return true;
          if (hook) await api(this, "DELETE", `/webhooks/${encodeURIComponent(hook.id)}`).catch(() => {});
          delete data.webhookId;
          delete data.secret;
          return false;
        },
        async create() {
          const events = this.getNodeParameter("events", []).filter((e) => EVENTS.includes(e));
          const hook = await api(this, "POST", "/webhooks", { boardId: this.getNodeParameter("boardId"), url: this.getNodeWebhookUrl("default"), events });
          const data = this.getWorkflowStaticData("node");
          data.webhookId = hook.id;
          data.secret = hook.secret;
          return true;
        },
        async delete() {
          const data = this.getWorkflowStaticData("node");
          if (data.webhookId) {
            try { await api(this, "DELETE", `/webhooks/${encodeURIComponent(data.webhookId)}`); } catch (error) { if (error?.httpCode !== "404") return false; }
          }
          delete data.webhookId;
          delete data.secret;
          return true;
        },
      },
    };
  }

  async webhook() {
    const req = this.getRequestObject();
    const data = this.getWorkflowStaticData("node");
    const raw = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(typeof req.rawBody === "string" ? req.rawBody : JSON.stringify(this.getBodyData()));
    const got = Buffer.from(String(req.headers["x-doshka-signature"] ?? ""));
    const want = data.secret ? Buffer.from("sha256=" + createHmac("sha256", data.secret).update(raw).digest("hex")) : null;
    if (!want || got.length !== want.length || !timingSafeEqual(got, want)) {
      const res = this.getResponseObject();
      res.status(401).json({ error: "Bad signature" });
      return { noWebhookResponse: true };
    }
    const body = this.getBodyData();
    const wanted = this.getNodeParameter("events", []);
    if (!wanted.includes(body.event)) return {}; // not an event we asked for: do not start the workflow
    const base = { event: body.event, boardId: body.boardId, boardTitle: body.title, boardUrl: await boardLink(this, body.boardId), at: body.at, by: body.by };
    if (this.getNodeParameter("split", true) && Array.isArray(body.items)) {
      return { workflowData: [body.items.map((item) => ({ json: { ...base, ...item } }))] };
    }
    return { workflowData: [[{ json: { ...base, ...body } }]] };
  }
}

module.exports = { DoshkaTrigger };
