# Doshka MCP server

[MCP](https://modelcontextprotocol.io) server for [Doshka](https://doshka-online.ru), an online whiteboard.
Ask Claude Desktop, Claude Code, Cursor or any other MCP client to create a board, put tasks on it as sticky notes
or draw a flowchart, and it does it with your own API key.

- One file, no dependencies, Node.js 18 or newer.
- Runs on your computer and talks only to the Doshka API with your key.

## Setup

1. Create an API key: Doshka home page → **API keys** → **Create key** (`dk_…`, shown once).
2. Nothing to download: `npx -y doshka-mcp` fetches the package from npm. Or download the single file https://doshka-online.ru/doshka-mcp.mjs and run it with `node`.
3. Add it to your MCP client.

Claude Desktop (Settings → Developer → Edit Config) or Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "doshka": {
      "command": "npx",
      "args": ["-y", "doshka-mcp"],
      "env": { "DOSHKA_API_KEY": "dk_..." }
    }
  }
}
```

With the downloaded file instead: `"command": "node", "args": ["/path/to/doshka-mcp.mjs"]`.

Claude Code:

```bash
claude mcp add doshka -e DOSHKA_API_KEY=dk_... -- npx -y doshka-mcp
```

Check the key: `DOSHKA_API_KEY=dk_... node doshka-mcp.mjs --check`.
`DOSHKA_URL` changes the site address (default `https://doshka-online.ru`).

## Tools

| Tool | What it does |
|---|---|
| `list_boards` | boards available with the key |
| `create_board` | new board, returns its link |
| `get_board` | every element: id, kind, text, position, arrow ends |
| `rename_board` | change the title |
| `add_stickers` | up to 100 sticky notes |
| `draw_diagram` | shapes (rectangle, ellipse, diamond), text, sticky notes and connected arrows, up to 200; shapes without x/y are laid out along the arrows (`layout`: `right` or `down`) below the board content |
| `update_element` | text, colour, position, size or link of one element |
| `delete_element` | delete one element (asks the assistant to confirm with the user first) |

API documentation: https://doshka-online.ru/en/developers

Source and issues: https://github.com/Shalfei92/doshka-integrations
