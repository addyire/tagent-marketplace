# tagent marketplace

tagent's built-in plugin marketplace, in the [Claude plugin marketplace](https://code.claude.com/docs/en/plugin-marketplaces) format (`.claude-plugin/marketplace.json`). tagent reads it from GitHub, so changes pushed here show up in tagent's plugin directory within about 30 minutes, without a tagent deploy.

## What's in it

For now, every plugin from [openai/plugins](https://github.com/openai/plugins) that has skills or MCP servers. Each entry is pinned to the upstream commit it was synced from.

## Syncing

The synced entries are generated. From a tagent checkout:

```sh
pnpm --filter @tagent/backend marketplace:sync <path to this repo>
```

The path defaults to `../tagent-marketplace` next to the tagent checkout. The script reads the upstream repos and rewrites `.claude-plugin/marketplace.json`; review the diff, commit and push. Upstream repos are listed in tagent's `apps/backend/scripts/sync-marketplace.ts`.
