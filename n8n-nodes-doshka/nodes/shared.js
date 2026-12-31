// Shared code of the Doshka nodes for n8n: requests to the public API with the key from the doshkaApi credentials,
// the board list for the drop-down, colours and events.
"use strict";

const COLORS = ["yellow", "green", "blue", "pink", "orange", "violet", "red", "teal", "lime", "cyan", "gray", "white"];
const EVENTS = ["board.changed", "sticker.created", "sticker.updated", "sticker.deleted", "comment.added"];

/** n8n error classes (n8n itself provides n8n-workflow); without it, plain Error so that the node still works. */
function errors() {
  try {
    const { NodeApiError, NodeOperationError } = require("n8n-workflow");
    return { NodeApiError, NodeOperationError };
  } catch {
    const Plain = class extends Error { constructor(_node, error, options = {}) { super(options.message ?? error?.message ?? String(error)); this.description = options.description; this.httpCode = error?.httpCode; } };
    return { NodeApiError: Plain, NodeOperationError: class extends Error { constructor(_node, message) { super(String(message?.message ?? message)); } } };
  }
}

const colorOptions = COLORS.map((c) => ({ name: c[0].toUpperCase() + c.slice(1), value: c }));

/** Site address from the credentials, without a trailing slash. */
async function baseUrl(ctx) {
  const cred = await ctx.getCredentials("doshkaApi");
  return String(cred.baseUrl || "https://doshka-online.ru").replace(/\/+$/, "");
}

/** Request to the Doshka API: path goes after /api/v1. API errors become readable node errors. */
async function api(ctx, method, path, body) {
  const { NodeApiError } = errors();
  const url = `${await baseUrl(ctx)}/api/v1${path}`;
  try {
    return await ctx.helpers.httpRequestWithAuthentication.call(ctx, "doshkaApi", {
      method, url, json: true, ...(body ? { body } : {}),
    });
  } catch (error) {
    const data = error?.response?.body ?? error?.cause?.response?.data ?? error?.description;
    const status = error?.httpCode ?? error?.response?.status ?? error?.cause?.response?.status;
    const text = typeof data === "object" && data?.error ? data.error : error?.message;
    throw new NodeApiError(ctx.getNode(), { message: String(text ?? "Doshka API error"), httpCode: status ? String(status) : undefined }, {
      message: `Doshka: ${text}`,
      description: { 401: "Check the API key in the credentials (Doshka home page → API keys).", 404: "No such board or element, or the key owner has no access to it.", 409: "The element is locked on the board. Unlock it in Doshka first.", 429: "More than 120 requests per minute for this key." }[status] ?? undefined,
    });
  }
}

/** Boards for the drop-down list (loadOptions). */
async function getBoards() {
  const { boards } = await api(this, "GET", "/boards");
  return boards.map((b) => ({ name: b.title || b.id, value: b.id, description: b.id }));
}

/** Board link for the next nodes (a chat message, an email). */
async function boardLink(ctx, id) {
  return `${await baseUrl(ctx)}/#/b/${id}`;
}

module.exports = { COLORS, EVENTS, colorOptions, api, getBoards, boardLink, errors };
