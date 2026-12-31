// "Doshka" node for n8n: boards, sticky notes, elements and diagrams through the public Doshka API.
// Typical uses: table rows, tasks or CRM requests → sticky notes; a process → a diagram with arrows;
// editing and deleting elements by id. Sticky notes from many input items are sent in batches of 100 per board
// (the API allows 120 requests per minute per key).
"use strict";

const { colorOptions, api, getBoards, boardLink, errors } = require("../shared");

const boardField = (operations, resource) => ({
  displayName: "Board Name or ID",
  name: "boardId",
  type: "options",
  typeOptions: { loadOptionsMethod: "getBoards" },
  required: true,
  default: "",
  description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>. The ID is the part after #/b/ in the board link.',
  displayOptions: { show: { resource: [resource], operation: operations } },
});

const show = (resource, operation) => ({ show: { resource: [resource], operation: [operation] } });

const number = (displayName, name, description) => ({ displayName, name, type: "number", default: 0, description });

class Doshka {
  constructor() {
    this.description = {
      displayName: "Doshka",
      name: "doshka",
      icon: "file:doshka.svg",
      group: ["output"],
      version: 1,
      subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
      description: "Create boards, add sticky notes and draw diagrams on the Doshka online whiteboard",
      defaults: { name: "Doshka" },
      inputs: ["main"],
      outputs: ["main"],
      usableAsTool: true,
      credentials: [{ name: "doshkaApi", required: true }],
      properties: [
        {
          displayName: "Resource",
          name: "resource",
          type: "options",
          noDataExpression: true,
          options: [
            { name: "Board", value: "board" },
            { name: "Diagram", value: "diagram" },
            { name: "Element", value: "element" },
            { name: "Sticky Note", value: "sticker" },
          ],
          default: "sticker",
        },
        // ---- operations ----
        {
          displayName: "Operation", name: "operation", type: "options", noDataExpression: true,
          displayOptions: { show: { resource: ["board"] } },
          options: [
            { name: "Create", value: "create", action: "Create a board", description: "Create a new board" },
            { name: "Get", value: "get", action: "Get a board", description: "Get a board with all its elements" },
            { name: "Get Many", value: "getAll", action: "Get many boards", description: "List the boards available with the key" },
            { name: "Rename", value: "rename", action: "Rename a board", description: "Change the board title" },
          ],
          default: "getAll",
        },
        {
          displayName: "Operation", name: "operation", type: "options", noDataExpression: true,
          displayOptions: { show: { resource: ["sticker"] } },
          options: [{ name: "Add", value: "add", action: "Add a sticky note", description: "Add a sticky note for each input item" }],
          default: "add",
        },
        {
          displayName: "Operation", name: "operation", type: "options", noDataExpression: true,
          displayOptions: { show: { resource: ["element"] } },
          options: [
            { name: "Create", value: "create", action: "Create an element", description: "Add a shape, text or an arrow between two elements" },
            { name: "Delete", value: "delete", action: "Delete an element", description: "Delete an element with its label" },
            { name: "Update", value: "update", action: "Update an element", description: "Change text, colour, position, size or link" },
          ],
          default: "create",
        },
        {
          displayName: "Operation", name: "operation", type: "options", noDataExpression: true,
          displayOptions: { show: { resource: ["diagram"] } },
          options: [{ name: "Draw", value: "draw", action: "Draw a diagram", description: "Draw shapes and connected arrows in one request" }],
          default: "draw",
        },
        // ---- board ----
        boardField(["get", "rename"], "board"),
        boardField(["add"], "sticker"),
        boardField(["create", "update", "delete"], "element"),
        boardField(["draw"], "diagram"),
        { displayName: "Title", name: "title", type: "string", default: "", required: true, displayOptions: { show: { resource: ["board"], operation: ["create", "rename"] } } },
        {
          displayName: "Additional Fields", name: "additionalFields", type: "collection", placeholder: "Add Field", default: {},
          displayOptions: show("board", "create"),
          options: [{ displayName: "Organisation ID", name: "orgId", type: "string", default: "", description: "Create the board in an organisation the key owner belongs to" }],
        },
        {
          displayName: "Split Into Items", name: "split", type: "boolean", default: false,
          description: "Whether to output one item per board element instead of one item with all elements",
          displayOptions: show("board", "get"),
        },
        // ---- sticky note ----
        { displayName: "Text", name: "text", type: "string", typeOptions: { rows: 3 }, default: "", required: true, description: "Text of the sticky note", displayOptions: show("sticker", "add") },
        { displayName: "Color", name: "color", type: "options", options: colorOptions, default: "yellow", displayOptions: show("sticker", "add") },
        {
          displayName: "Additional Fields", name: "stickerFields", type: "collection", placeholder: "Add Field", default: {},
          displayOptions: show("sticker", "add"),
          options: [number("X", "x", "Left edge. Without X and Y the notes line up in rows of 5 below the board content."), number("Y", "y", "Top edge")],
        },
        // ---- element ----
        {
          displayName: "Type", name: "type", type: "options", default: "rectangle", displayOptions: show("element", "create"),
          options: [
            { name: "Arrow", value: "arrow", description: "An arrow between two elements" },
            { name: "Diamond", value: "diamond", description: "A decision in a flowchart" },
            { name: "Ellipse", value: "ellipse", description: "Start or end in a flowchart" },
            { name: "Rectangle", value: "rectangle", description: "A step" },
            { name: "Sticky Note", value: "sticker" },
            { name: "Text", value: "text" },
          ],
        },
        { displayName: "From Element ID", name: "from", type: "string", default: "", required: true, description: "Where the arrow starts (an element ID from a previous step or Get board)", displayOptions: { show: { resource: ["element"], operation: ["create"], type: ["arrow"] } } },
        { displayName: "To Element ID", name: "to", type: "string", default: "", required: true, description: "Where the arrow ends", displayOptions: { show: { resource: ["element"], operation: ["create"], type: ["arrow"] } } },
        { displayName: "Text", name: "elementText", type: "string", typeOptions: { rows: 2 }, default: "", description: "Label inside the shape or on the arrow, or the text itself", displayOptions: show("element", "create") },
        {
          displayName: "Additional Fields", name: "elementFields", type: "collection", placeholder: "Add Field", default: {},
          displayOptions: show("element", "create"),
          options: [
            { displayName: "Color", name: "color", type: "options", options: colorOptions, default: "white" },
            { displayName: "Font Size", name: "fontSize", type: "number", default: 20, typeOptions: { minValue: 8, maxValue: 120 }, description: "Only for Text" },
            number("Height", "height"),
            { displayName: "Link", name: "link", type: "string", default: "", placeholder: "https://…" },
            number("Width", "width"),
            number("X", "x", "Left edge"),
            number("Y", "y", "Top edge"),
          ],
        },
        { displayName: "Element ID", name: "elementId", type: "string", default: "", required: true, displayOptions: { show: { resource: ["element"], operation: ["update", "delete"] } } },
        {
          displayName: "Update Fields", name: "updateFields", type: "collection", placeholder: "Add Field", default: {},
          displayOptions: show("element", "update"),
          options: [
            { displayName: "Color", name: "color", type: "options", options: colorOptions, default: "yellow" },
            number("Height", "height"),
            { displayName: "Link", name: "link", type: "string", default: "", placeholder: "https://… (empty removes the link)" },
            { displayName: "Text", name: "text", type: "string", typeOptions: { rows: 2 }, default: "", description: "New text; empty removes a shape label" },
            number("Width", "width"),
            number("X", "x", "Left edge"),
            number("Y", "y", "Top edge"),
          ],
        },
        // ---- diagram ----
        {
          displayName: "Layout", name: "layout", type: "options", default: "right", displayOptions: show("diagram", "draw"),
          options: [
            { name: "Left to Right", value: "right" },
            { name: "Top to Bottom", value: "down" },
          ],
          description: "How shapes without x and y are laid out along the arrows, below the board content",
        },
        {
          displayName: "Elements (JSON)", name: "elements", type: "json", required: true, displayOptions: show("diagram", "draw"),
          default: JSON.stringify([
            { type: "ellipse", ref: "start", text: "New order", color: "green" },
            { type: "diamond", ref: "paid", text: "Paid?" },
            { type: "rectangle", ref: "ship", text: "Ship", color: "blue" },
            { type: "arrow", from: "start", to: "paid" },
            { type: "arrow", from: "paid", to: "ship", text: "yes" },
          ], null, 2),
          description: "Array of elements: type (sticker, rectangle, ellipse, diamond, text, arrow), ref, text, color, x, y, width, height, link; arrows connect from and to (a ref from this list or an element ID on the board). Up to 200.",
        },
      ],
    };
    this.methods = { loadOptions: { getBoards } };
  }

  async execute() {
    const { NodeOperationError } = errors();
    const items = this.getInputData();
    const resource = this.getNodeParameter("resource", 0);
    const operation = this.getNodeParameter("operation", 0);
    const out = [];
    const fail = (i, error) => {
      if (!this.continueOnFail()) throw error;
      out.push({ json: { error: error.message }, pairedItem: { item: i } });
    };
    const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v !== undefined && v !== null));

    // sticky notes go in batches of 100 per board, not one request per row
    if (resource === "sticker" && operation === "add") {
      const groups = new Map();
      for (let i = 0; i < items.length; i++) {
        try {
          const boardId = this.getNodeParameter("boardId", i);
          const sticker = clean({ text: String(this.getNodeParameter("text", i) ?? ""), color: this.getNodeParameter("color", i), ...this.getNodeParameter("stickerFields", i, {}) });
          if (!groups.has(boardId)) groups.set(boardId, []);
          groups.get(boardId).push({ i, sticker });
        } catch (error) { fail(i, error); }
      }
      for (const [boardId, list] of groups) {
        const link = await boardLink(this, boardId);
        for (let k = 0; k < list.length; k += 100) {
          const chunk = list.slice(k, k + 100);
          try {
            const { created } = await api(this, "POST", `/boards/${encodeURIComponent(boardId)}/stickers`, { stickers: chunk.map((c) => c.sticker) });
            chunk.forEach((c, n) => out.push({ json: { id: created[n], boardId, text: c.sticker.text, color: c.sticker.color, boardUrl: link }, pairedItem: { item: c.i } }));
          } catch (error) {
            if (!this.continueOnFail()) throw error;
            chunk.forEach((c) => out.push({ json: { error: error.message }, pairedItem: { item: c.i } }));
          }
        }
      }
      return [out];
    }

    // the board list is requested once, however many items come in
    if (resource === "board" && operation === "getAll") {
      const { boards } = await api(this, "GET", "/boards");
      for (const b of boards) out.push({ json: { ...b, boardUrl: await boardLink(this, b.id) }, pairedItem: { item: 0 } });
      return [out];
    }

    for (let i = 0; i < items.length; i++) {
      try {
        const boardId = resource === "board" && operation === "create" ? null : this.getNodeParameter("boardId", i);
        const path = boardId ? `/boards/${encodeURIComponent(boardId)}` : "";
        const push = (json) => out.push({ json, pairedItem: { item: i } });
        if (resource === "board" && operation === "create") {
          const extra = this.getNodeParameter("additionalFields", i, {});
          const b = await api(this, "POST", "/boards", clean({ title: this.getNodeParameter("title", i), orgId: extra.orgId }));
          push({ ...b, boardUrl: await boardLink(this, b.id) });
        } else if (resource === "board" && operation === "rename") {
          push(await api(this, "PATCH", path, { title: this.getNodeParameter("title", i) }));
        } else if (resource === "board" && operation === "get") {
          const b = await api(this, "GET", path);
          if (this.getNodeParameter("split", i, false)) {
            for (const el of b.elements.filter((e) => !e.containerId)) push({ boardId: b.id, boardTitle: b.title, ...el });
          } else push({ ...b, boardUrl: await boardLink(this, b.id) });
        } else if (resource === "element" && operation === "create") {
          const type = this.getNodeParameter("type", i);
          const spec = clean({ type, text: this.getNodeParameter("elementText", i, ""), ...this.getNodeParameter("elementFields", i, {}) });
          if (type === "arrow") Object.assign(spec, { from: this.getNodeParameter("from", i), to: this.getNodeParameter("to", i) });
          const { created } = await api(this, "POST", `${path}/elements`, { elements: [spec] });
          push({ ...created[0], boardId, boardUrl: await boardLink(this, boardId) });
        } else if (resource === "element" && operation === "update") {
          const fields = this.getNodeParameter("updateFields", i, {});
          if (!Object.keys(fields).length) throw new NodeOperationError(this.getNode(), "Add at least one field to update", { itemIndex: i });
          push(await api(this, "PATCH", `${path}/elements/${encodeURIComponent(this.getNodeParameter("elementId", i))}`, fields));
        } else if (resource === "element" && operation === "delete") {
          const elementId = this.getNodeParameter("elementId", i);
          await api(this, "DELETE", `${path}/elements/${encodeURIComponent(elementId)}`);
          push({ deleted: true, id: elementId, boardId });
        } else if (resource === "diagram" && operation === "draw") {
          let elements = this.getNodeParameter("elements", i);
          if (typeof elements === "string") {
            try { elements = JSON.parse(elements); } catch { throw new NodeOperationError(this.getNode(), "Elements must be a JSON array", { itemIndex: i }); }
          }
          if (!Array.isArray(elements)) throw new NodeOperationError(this.getNode(), "Elements must be a JSON array", { itemIndex: i });
          const { created } = await api(this, "POST", `${path}/elements`, { elements, layout: this.getNodeParameter("layout", i, "right") });
          push({ boardId, created, boardUrl: await boardLink(this, boardId) });
        } else {
          throw new NodeOperationError(this.getNode(), `Unknown operation ${resource}:${operation}`);
        }
      } catch (error) { fail(i, error); }
    }
    return [out];
  }
}

module.exports = { Doshka };
