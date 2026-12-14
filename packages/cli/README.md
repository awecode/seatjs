# seatjs CLI and MCP server

Command line and MCP tools for [seatjs](https://seatjs.com) seat map charts. An agent can write a chart, validate it, render it to PNG, look at the picture and fix the chart. Needs Node 20 or later. The package is `@seatjs/cli`; the command it installs is `seatjs`.

```sh
npx @seatjs/cli --help
```

| Command | What it does |
|---|---|
| `seatjs validate chart.json [--json]` | Path-precise errors (`objects[2].rows[0].count must be >= 1`). Exits 1 on any error. |
| `seatjs render chart.json -o out.png [--status status.json] [--width 1200] [--font file.ttf]` | Draws SVG or PNG (by extension). `status.json` maps seat ID to status. |
| `seatjs stats chart.json [--json]` | Seats per section and category, GA capacity, total. Validates first. |
| `seatjs from-grid plan.json > chart.json` | Converts a Thuprai/seatchart grid plan. |
| `seatjs schema [chart\|options]` | Prints the JSON Schema. |
| `seatjs mcp` | Starts the MCP server on stdio. |

PNG output uses `@resvg/resvg-wasm` and is loaded only when you ask for a PNG. Labels use `--font <file>` if given, otherwise a system sans font (Arial, DejaVu Sans or Liberation Sans); with neither, the PNG has no text.

## MCP tools

`validate_chart`, `render_chart` (returns a PNG image), `chart_stats`, `chart_schema` and `from_grid`. The chart tools take either `chart` (the JSON) or `path`, which must be a `.json` file inside the server's working directory.

### Claude Code

```sh
claude mcp add seatjs -- npx -y @seatjs/cli mcp
```

### Cursor

`.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "seatjs": { "command": "npx", "args": ["-y", "@seatjs/cli", "mcp"] }
  }
}
```

### Codex

`~/.codex/config.toml`:

```toml
[mcp_servers.seatjs]
command = "npx"
args = ["-y", "@seatjs/cli", "mcp"]
```

## License

PolyForm Noncommercial 1.0.0. Commercial licenses at [seatjs.com](https://seatjs.com).
