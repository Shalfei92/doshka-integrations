# Doshka integrations

[![tests](https://github.com/Shalfei92/doshka-integrations/actions/workflows/test.yml/badge.svg)](https://github.com/Shalfei92/doshka-integrations/actions/workflows/test.yml)
[![doshka-mcp on npm](https://img.shields.io/npm/v/doshka-mcp?label=doshka-mcp)](https://www.npmjs.com/package/doshka-mcp)
[![n8n-nodes-doshka on npm](https://img.shields.io/npm/v/n8n-nodes-doshka?label=n8n-nodes-doshka)](https://www.npmjs.com/package/n8n-nodes-doshka)

Open-source clients for the public API of [Doshka](https://doshka-online.ru/en/), a real-time online whiteboard.

| Folder | What it is | Install |
|---|---|---|
| [`mcp`](mcp) | MCP server: Claude, Cursor and other AI assistants create boards, add sticky notes and draw diagrams | `npx -y doshka-mcp` |
| [`n8n-nodes-doshka`](n8n-nodes-doshka) | n8n community nodes: write to boards from a workflow, start a workflow when a board changes | n8n → Settings → Community nodes → `n8n-nodes-doshka` |

![A Doshka board with an order process: shapes connected with arrows and three sticky notes under them](docs/board.png)

*Everything on this board was made by the MCP server in three calls: `create_board`, `draw_diagram`, `add_stickers`.
The shapes were sent without coordinates; the layout is automatic.*

## Quick start with Claude Code

1. Open [Doshka](https://doshka-online.ru/en/), sign in, then **API keys** → **Create key**. Keys work on the free plan.
2. Add the server:

   ```bash
   claude mcp add doshka -e DOSHKA_API_KEY=dk_... -- npx -y doshka-mcp
   ```

3. Ask for something:

   > Create a board "Release 2.4" and draw our release process: build, tests, review, deploy.
   > If the tests fail, go back to build. Put the open questions below as sticky notes.

Claude Desktop and Cursor: see [`mcp/README.md`](mcp/README.md).

## Design notes

- **No runtime dependencies.** The MCP server is one file that speaks JSON-RPC over stdio; the n8n package uses only what n8n provides.
- **Only the user's own key.** Both clients call the Doshka API and nothing else, and see only the boards the key owner can open.
- **Errors are written for the reader.** The assistant gets the API message with a hint (wrong key, locked element, rate limit),
  so it can correct the request or explain the problem.
- **Batches instead of loops.** The n8n node sends sticky notes in groups of 100: a table with 1,000 rows takes 10 requests.
- **Signed webhooks.** The n8n trigger compares the HMAC-SHA256 signature in constant time and rejects anything else.

## Development

Node.js 20 or newer for the tests; the packages themselves run on 18.

```bash
npm test
```

There is nothing to install. The tests start the real MCP server over stdio and run the n8n nodes against a small local
stand-in for the API ([`test/mock-api.mjs`](test/mock-api.mjs)), so they need neither a key nor a network.

API reference: <https://doshka-online.ru/en/developers>. Bugs and ideas: [issues](https://github.com/Shalfei92/doshka-integrations/issues).

The Doshka service itself is a separate, closed-source product. The code in this repository is under the [MIT license](LICENSE).
