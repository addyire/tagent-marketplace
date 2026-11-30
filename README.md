# tagent marketplace

tagent's built-in plugin marketplace. It has Gmail, Google Calendar and Google Drive, copied from [openai/plugins](https://github.com/openai/plugins) (at `981b02c`), and tagent's own iMessage plugin. It uses the same Codex marketplace layout: the marketplace is `.agents/plugins/marketplace.json`, and each plugin lives in `plugins/<name>/` with a `.codex-plugin/plugin.json` manifest, its skills, MCP servers and icons.

tagent reads this repo from GitHub, so changes pushed here show up in tagent's plugin directory within about 30 minutes, without a tagent deploy. tagent uses each plugin's skills and MCP servers, and shows the `interface.logo` from its manifest.

## Tools

Each MCP server in a plugin's `.mcp.json` lists its tools under `tools`, with a display name and whether the tool only reads:

```json
"tools": {
  "search_threads": { "title": "Search email threads", "readOnly": true },
  "send_message": { "title": "Send email message", "readOnly": false }
}
```

tagent shows the title in chats and approval requests. A tagent user's shared default agent runs read-only tools without asking its owner. A tool left out falls back to what the server itself reports. The lists here come from each server's own tool annotations; Calendar's titles are written by hand, because its annotations are sentences.

## Hiding duplicates

`marketplace.json` has a `hide` map, keyed by GitHub repo, of plugins tagent leaves out of other marketplaces. It hides OpenAI's copies of the three plugins here, so they aren't listed twice:

```json
"hide": { "openai/plugins": ["gmail", "google-calendar", "google-drive"] }
```

## Updating from upstream

```sh
git clone --depth 1 https://github.com/openai/plugins.git /tmp/openai-plugins
for p in gmail google-calendar google-drive; do
  rsync -a --delete --exclude .app.json --exclude tests /tmp/openai-plugins/plugins/$p/ plugins/$p/
done
```

Upstream's manifests point at ChatGPT apps (`"apps": "./.app.json"`), which tagent doesn't use, and its `.mcp.json` files have no `tools`. Remove the `apps` line, put the `tools` lists back, review the diff and update the commit above, then commit and push.

## iMessage

`plugins/imessage/` is tagent's own plugin. It wraps [imsg](https://github.com/openclaw/imsg) as a **host mod**: its MCP server is marked `"host": true` in `.mcp.json`, so it runs on the user's Mac through tagent's host bridge instead of in the agent's container. `.mcp.json` also lists the platforms it runs on (`darwin`), what the Mac needs (`requirements`), and the `settings` tagent shows on the plugin page and passes to the server as env vars. See the host mods section of tagent's README for how host access and the bridge work.
