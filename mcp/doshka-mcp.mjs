#!/usr/bin/env node
// Doshka MCP server: lets AI assistants (Claude Desktop, Claude Code, Cursor and other MCP clients) create boards,
// add sticky notes, draw diagrams, and edit or delete elements when the user asks for it.
// It runs on the user's computer with THEIR API key (DOSHKA_API_KEY) and talks only to the public Doshka API:
// board content goes nowhere except Doshka and the assistant the user has chosen.
// One file, no dependencies, Node.js 18+. Protocol: JSON-RPC 2.0, one message per line, over stdio.
//
// Environment: DOSHKA_API_KEY, a dk_… key (Doshka home page → API keys); DOSHKA_URL, the site address
// (default https://doshka-online.ru). To test a key: node doshka-mcp.mjs --check

const VERSION = "1.0.2";
const SITE = String(process.env.DOSHKA_URL || "https://doshka-online.ru").replace(/\/+$/, "");
const KEY = String(process.env.DOSHKA_API_KEY || "").trim();
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const COLORS = ["yellow", "green", "blue", "pink", "orange", "violet", "red", "teal", "lime", "cyan", "gray", "white"];
const SHAPES = ["sticker", "rectangle", "ellipse", "diamond", "text", "arrow"];

const boardUrl = (id) => `${SITE}/#/b/${id}`;

class ApiError extends Error {}

/** Request to the public Doshka API. */
async function api(method, path, body) {
  if (!KEY) throw new ApiError("DOSHKA_API_KEY is not set. Create a key in Doshka (home page → API keys) and put it into the MCP server settings.");
  let res;
  try {
    res = await fetch(`${SITE}/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${KEY}`, ...(body ? { "Content-Type": "application/json" } : {}), "User-Agent": `doshka-mcp/${VERSION}` },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    throw new ApiError(`Cannot reach ${SITE}: ${err?.message ?? err}`);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const hint = { 401: " (the API key is missing, wrong or deleted)", 404: " (no such board or element, or no access)", 409: " (the element is locked on the board; unlock it in Doshka first)", 429: " (too many requests: 120 per minute per key)" }[res.status] ?? "";
    throw new ApiError(`Doshka API ${res.status}: ${data?.error ?? (text.slice(0, 300) || res.statusText)}${hint}`);
  }
  return data;
}

// ---------- tools ----------

const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const num = (description) => ({ type: "number", description });
const boardId = str("Board id (from list_boards, create_board or a board link …/#/b/<id>)");

/** Short board summary for the assistant: what is on it and how to refer to it. */
function describeBoard(board) {
  const els = board.elements.filter((e) => !e.containerId);
  const lines = els.slice(0, 400).map((e) => {
    const what = e.sticker ? `sticker ${e.sticker}` : e.type;
    const text = (e.label ?? e.text ?? "").replace(/\s+/g, " ").slice(0, 200);
    const link = e.type === "arrow" ? ` ${e.from ?? "?"} → ${e.to ?? "?"}` : "";
    return `- ${e.id} | ${what}${link} | ${text ? JSON.stringify(text) : "-"} | x=${e.x} y=${e.y} w=${e.width} h=${e.height}${e.link ? ` | link ${e.link}` : ""}${e.locked ? " | locked" : ""}`;
  });
  const more = els.length > 400 ? `\n… and ${els.length - 400} more elements` : "";
  return `Board "${board.title}" (${board.id}), ${els.length} elements. Open: ${boardUrl(board.id)}\nid | kind | text | position${lines.length ? `\n${lines.join("\n")}` : "\n(empty board)"}${more}`;
}

const TOOLS = [
  {
    name: "list_boards",
    title: "List boards",
    description: "List the Doshka whiteboards the user can open with this API key (personal and organisation boards).",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: true },
    async run() {
      const { boards } = await api("GET", "/boards");
      if (!boards.length) return "No boards yet. Use create_board.";
      return boards.map((b) => `- ${b.id} | ${JSON.stringify(b.title)} | ${new Date(b.created).toISOString().slice(0, 10)}${b.orgId ? ` | org ${b.orgId}` : ""} | ${boardUrl(b.id)}`).join("\n");
    },
  },
  {
    name: "create_board",
    title: "Create a board",
    description: "Create a new Doshka whiteboard and return its id and link. Give the link to the user so they can open the board.",
    inputSchema: { type: "object", properties: { title: str("Board title", { maxLength: 120 }), orgId: str("Optional organisation id; by default the board is personal") } },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async run({ title, orgId }) {
      const b = await api("POST", "/boards", { title: title ?? "", ...(orgId ? { orgId } : {}) });
      return `Created board "${b.title}" (${b.id}). Open: ${boardUrl(b.id)}`;
    },
  },
  {
    name: "get_board",
    title: "Read a board",
    description: "Read a board: every element with its id, kind (sticker colour, rectangle, ellipse, diamond, text, arrow from → to), text and position. Use the ids to edit or delete elements and to connect new arrows to existing shapes.",
    inputSchema: { type: "object", required: ["board_id"], properties: { board_id: boardId } },
    annotations: { readOnlyHint: true, openWorldHint: true },
    async run({ board_id }) {
      return describeBoard(await api("GET", `/boards/${encodeURIComponent(board_id)}`));
    },
  },
  {
    name: "rename_board",
    title: "Rename a board",
    description: "Change the title of a board.",
    inputSchema: { type: "object", required: ["board_id", "title"], properties: { board_id: boardId, title: str("New title", { maxLength: 120 }) } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async run({ board_id, title }) {
      const b = await api("PATCH", `/boards/${encodeURIComponent(board_id)}`, { title });
      return `Board ${b.id} is now called "${b.title}".`;
    },
  },
  {
    name: "add_stickers",
    title: "Add sticky notes",
    description: "Add sticky notes to a board (up to 100 per call): tasks, ideas, survey answers, retro notes. Without x and y they line up in rows of 5 below the board content. People who have the board open see them instantly.",
    inputSchema: {
      type: "object", required: ["board_id", "stickers"],
      properties: {
        board_id: boardId,
        stickers: {
          type: "array", minItems: 1, maxItems: 100,
          items: { type: "object", required: ["text"], properties: { text: str("Note text; \\n for a new line"), color: str("Note colour", { enum: COLORS }), x: num("Left edge"), y: num("Top edge") } },
        },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async run({ board_id, stickers }) {
      const { created } = await api("POST", `/boards/${encodeURIComponent(board_id)}/stickers`, { stickers });
      return `Added ${created.length} sticky notes: ${created.join(", ")}. Open: ${boardUrl(board_id)}`;
    },
  },
  {
    name: "draw_diagram",
    title: "Draw a diagram",
    description: "Draw shapes, text, sticky notes and connected arrows on a board in one call (up to 200 elements): flowcharts, process maps, org charts, mind maps, architecture sketches. "
      + "Give every shape a ref and connect shapes with arrows {type:'arrow', from, to, text?}; from/to is a ref from this call or the id of an element already on the board (see get_board). "
      + "Omit x and y and the shapes are laid out automatically in layers along the arrows (layout 'right' or 'down'), below the existing board content. "
      + "Arrows stay attached: when someone drags a shape in Doshka, its arrows follow. Shapes for decisions: diamond; start/end: ellipse; steps: rectangle.",
    inputSchema: {
      type: "object", required: ["board_id", "elements"],
      properties: {
        board_id: boardId,
        layout: str("Automatic layout for shapes without x/y: right (default, left-to-right flow) or down (top-to-bottom)", { enum: ["right", "down"] }),
        elements: {
          type: "array", minItems: 1, maxItems: 200,
          items: {
            type: "object", required: ["type"],
            properties: {
              type: str("Element kind", { enum: SHAPES }),
              ref: str("Your label for this shape, used in from/to of arrows"),
              text: str("Label inside the shape, on the arrow, the note text, or the text itself; \\n for a new line"),
              color: str("Fill colour (shapes and sticky notes)", { enum: COLORS }),
              x: num("Left edge (omit for automatic layout)"), y: num("Top edge (omit for automatic layout)"),
              width: num("Width"), height: num("Height"),
              fontSize: { type: "number", minimum: 8, maximum: 120, description: "type text only" },
              link: str("https:// link opened from the element"),
              from: str("Arrows: ref or element id where the arrow starts"),
              to: str("Arrows: ref or element id where the arrow ends"),
            },
          },
        },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async run({ board_id, elements, layout = "right" }) {
      // shapes without x/y are laid out by the API itself
      const { created } = await api("POST", `/boards/${encodeURIComponent(board_id)}/elements`, { elements, layout: layout === "down" ? "down" : "right" });
      const list = created.map((c) => `${c.ref !== undefined ? `${c.ref} → ` : ""}${c.id} (${c.type})`).join(", ");
      return `Drew ${created.length} elements: ${list}. Open: ${boardUrl(board_id)}`;
    },
  },
  {
    name: "update_element",
    title: "Change an element",
    description: "Change one element on a board: text (label of a shape or arrow, note text), colour, position, size or link. Send only what changes. Moving a shape moves its label and the ends of its arrows. An empty text removes a shape label; an empty link removes the link.",
    inputSchema: {
      type: "object", required: ["board_id", "element_id"],
      properties: {
        board_id: boardId, element_id: str("Element id from get_board or draw_diagram"),
        text: str("New text"), color: str("New colour", { enum: COLORS }),
        x: num("New left edge"), y: num("New top edge"), width: num("New width"), height: num("New height"),
        link: str("https:// link, or empty to remove it"),
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async run({ board_id, element_id, ...patch }) {
      const r = await api("PATCH", `/boards/${encodeURIComponent(board_id)}/elements/${encodeURIComponent(element_id)}`, patch);
      return `Updated ${r.type} ${r.id}.`;
    },
  },
  {
    name: "delete_element",
    title: "Delete an element",
    description: "Delete one element from a board together with its label; arrows connected to it stay but are detached. Ask the user before deleting things they did not ask to delete.",
    inputSchema: { type: "object", required: ["board_id", "element_id"], properties: { board_id: boardId, element_id: str("Element id from get_board") } },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async run({ board_id, element_id }) {
      await api("DELETE", `/boards/${encodeURIComponent(board_id)}/elements/${encodeURIComponent(element_id)}`);
      return `Deleted element ${element_id}.`;
    },
  },
];

const INSTRUCTIONS = "Doshka is an online whiteboard. Use these tools when the user asks to put tasks, ideas or notes on a board, or to draw a diagram, flowchart, process or mind map. "
  + "Usually: list_boards or create_board, then add_stickers or draw_diagram, then give the user the board link. Use get_board before editing an existing board. "
  + "Write board content in the user's language.";

// ---------- MCP protocol (JSON-RPC 2.0, one message per line, over stdio) ----------

function send(msg) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...msg })}\n`);
}

async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  try {
    let result;
    if (method === "initialize") {
      const asked = params?.protocolVersion;
      result = {
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "doshka", title: "Doshka whiteboard", version: VERSION },
        instructions: INSTRUCTIONS,
      };
    } else if (method === "ping") {
      result = {};
    } else if (method === "tools/list") {
      result = { tools: TOOLS.map(({ run, ...t }) => t) };
    } else if (method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) throw Object.assign(new Error(`Unknown tool: ${params?.name}`), { code: -32602 });
      try {
        const text = await tool.run(params?.arguments ?? {});
        result = { content: [{ type: "text", text }] };
      } catch (err) {
        // API errors go back to the assistant as a result, so it can fix the request or explain the problem to the user
        if (!(err instanceof ApiError) && !(err instanceof TypeError)) throw err;
        result = { content: [{ type: "text", text: String(err.message) }], isError: true };
      }
    } else if (method?.startsWith("notifications/")) {
      return; // initialized, cancelled: no reply needed
    } else if (method === "resources/list" || method === "prompts/list") {
      result = method === "resources/list" ? { resources: [] } : { prompts: [] };
    } else {
      throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
    }
    if (isRequest) send({ id, result });
  } catch (err) {
    if (isRequest) send({ id, error: { code: err.code ?? -32603, message: String(err.message ?? err) } });
  }
}

async function check() {
  console.log(`Doshka MCP ${VERSION}, site ${SITE}`);
  if (!KEY) { console.log("DOSHKA_API_KEY is not set."); process.exitCode = 1; return; }
  try {
    const me = await api("GET", "/me");
    const { boards } = await api("GET", "/boards");
    console.log(`OK: key of ${me.name || me.email}, ${boards.length} boards.`);
  } catch (err) {
    console.log(String(err.message ?? err));
    process.exitCode = 1;
  }
}

if (process.argv.includes("--check")) await check();
else if (process.argv.includes("--version")) console.log(VERSION);
else {
  let buffer = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { send({ id: null, error: { code: -32700, message: "Parse error" } }); continue; }
      for (const one of Array.isArray(msg) ? msg : [msg]) void handle(one);
    }
  });
  // When the client closes stdin, Node.js exits by itself after the running requests are finished.
  // No process.exit() here: right after a fetch it can crash Node.js on Windows (libuv assertion in async.c).
}
