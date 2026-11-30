# tagent marketplace

tagent's built-in plugin marketplace. It's a copy of [openai/plugins](https://github.com/openai/plugins) (currently at `981b02c`), in the same Codex marketplace layout: the marketplace is `.agents/plugins/marketplace.json`, and each plugin lives in `plugins/<name>/` with a `.codex-plugin/plugin.json` manifest, its skills, MCP servers and icons.

tagent reads this repo from GitHub, so changes pushed here show up in tagent's plugin directory within about 30 minutes, without a tagent deploy. tagent uses each plugin's skills and MCP servers, and shows the `interface.logo` from its manifest.

## Updating from upstream

```sh
git clone --depth 1 https://github.com/openai/plugins.git /tmp/openai-plugins
rsync -a --delete --exclude .git --exclude .github --exclude README.md /tmp/openai-plugins/ ./
```

Review the diff, update the commit above, then commit and push.
