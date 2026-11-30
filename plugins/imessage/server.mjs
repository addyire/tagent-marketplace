#!/usr/bin/env node
// iMessage MCP server for tagent: wraps the `imsg` CLI (https://github.com/openclaw/imsg).
// No dependencies, so the host bridge can run it with plain `node`. It needs `imsg` on the host
// (macOS 14+, `brew install steipete/tap/imsg`), Full Disk Access to read the Messages database,
// and Automation → Messages to send. Speaks MCP over stdio (newline-delimited JSON-RPC).

import { execFile } from "node:child_process";
import { createInterface } from "node:readline";

// Settings, edited on the plugin's page in tagent and passed as env vars (see .mcp.json).
const env = process.env;
const BIN = env.IMSG_BIN || "imsg";
const flag = (v, fallback) => (v === undefined || v === "" ? fallback : v === "true");
const CONTACTS = flag(env.IMSG_CONTACTS, true);
const SERVICE = ["auto", "imessage", "sms"].includes(env.IMSG_SERVICE) ? env.IMSG_SERVICE : "auto";
const SMS_FALLBACK = flag(env.IMSG_SMS_FALLBACK, true);
const REGION = /^[A-Za-z]{2}$/.test(env.IMSG_REGION ?? "") ? env.IMSG_REGION.toUpperCase() : null;
const allowed = (env.IMSG_ALLOWED_CHATS ?? "")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isInteger(n) && n > 0);
/** Chat ids the agent may see and message; null means every chat. */
const ALLOWED_CHATS = allowed.length ? new Set(allowed) : null;
const MAX_OUTPUT = 200_000;

function checkChat(chatId) {
  if (ALLOWED_CHATS && !ALLOWED_CHATS.has(chatId)) {
    throw new Error(`Chat ${chatId} isn't one of the chats this plugin is allowed to use.`);
  }
}

const contacts = () => (CONTACTS ? [] : ["--no-contacts"]);
const int = (description, extra = {}) => ({ type: "integer", minimum: 1, description, ...extra });

const tools = [
  {
    name: "list_chats",
    title: "List chats",
    description:
      "List recent iMessage/SMS conversations, newest first, with their chat_id, name, participants, service and unread count.",
    inputSchema: {
      type: "object",
      properties: {
        limit: int("How many chats (default 20)", { maximum: 200 }),
        unread_only: { type: "boolean", description: "Only chats with unread messages" },
      },
    },
    annotations: { readOnlyHint: true },
    // With an allowlist, read wider and filter, so the allowed chats still show up.
    args: (a) => [
      "chats",
      "--limit",
      String(ALLOWED_CHATS ? 500 : (a.limit ?? 20)),
      ...(a.unread_only ? ["--unread-only"] : []),
      ...contacts(),
    ],
    filter: (rows, a) =>
      ALLOWED_CHATS ? rows.filter((r) => ALLOWED_CHATS.has(r?.id)).slice(0, a.limit ?? 20) : rows,
  },
  {
    name: "chat_details",
    title: "Get chat details",
    description: "One chat's identifier, GUID, service, participants and whether it's a group.",
    inputSchema: {
      type: "object",
      properties: { chat_id: int("chat_id from list_chats") },
      required: ["chat_id"],
    },
    annotations: { readOnlyHint: true },
    args: (a) => {
      checkChat(a.chat_id);
      return ["group", "--chat-id", String(a.chat_id), ...contacts()];
    },
  },
  {
    name: "read_messages",
    title: "Read messages",
    description:
      "Read a chat's messages, newest first. Each has text, sender, is_from_me, created_at and attachment metadata.",
    inputSchema: {
      type: "object",
      properties: {
        chat_id: int("chat_id from list_chats"),
        limit: int("How many messages (default 30)", { maximum: 500 }),
        start: { type: "string", description: "Only messages after this ISO 8601 time, with timezone" },
        end: { type: "string", description: "Only messages before this ISO 8601 time, with timezone" },
        participants: {
          type: "array",
          items: { type: "string" },
          description: "Only messages from these handles (phone numbers or emails), for group chats",
        },
      },
      required: ["chat_id"],
    },
    annotations: { readOnlyHint: true },
    args: (a) => {
      checkChat(a.chat_id);
      return [
        "history",
        "--chat-id",
        String(a.chat_id),
        "--limit",
        String(a.limit ?? 30),
        ...(a.start ? ["--start", String(a.start)] : []),
        ...(a.end ? ["--end", String(a.end)] : []),
        ...(Array.isArray(a.participants) && a.participants.length
          ? ["--participants", a.participants.map(String).join(",")]
          : []),
        ...contacts(),
      ];
    },
  },
  {
    name: "send_message",
    title: "Send message",
    description: `Send a message (and/or a file on the Mac) through Messages.app. Give chat_id to reply in an existing chat${
      ALLOWED_CHATS ? "" : ", or `to` (E.164 phone number, email, or contact name) for a direct message"
    }. Sends can't be undone; if the result says may_have_completed, don't retry.`,
    inputSchema: {
      type: "object",
      properties: {
        chat_id: int("Existing chat to send in (preferred for replies and groups)"),
        ...(ALLOWED_CHATS
          ? {}
          : { to: { type: "string", description: "Recipient for a direct message, e.g. +14155551212" } }),
        text: { type: "string" },
        file: { type: "string", description: "Absolute path of a file on the Mac to attach" },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    timeoutMs: 120_000,
    args: (a) => {
      if (ALLOWED_CHATS && a.to)
        throw new Error("This plugin may only reply in its allowed chats; use chat_id.");
      if (Boolean(a.chat_id) === Boolean(a.to)) throw new Error("Give exactly one of chat_id or to.");
      if (!a.text && !a.file) throw new Error("Give text, file, or both.");
      if (a.chat_id) checkChat(a.chat_id);
      return [
        "send",
        ...(a.chat_id ? ["--chat-id", String(a.chat_id)] : ["--to", String(a.to)]),
        ...(a.text ? ["--text", String(a.text)] : []),
        ...(a.file ? ["--file", String(a.file)] : []),
        // Service, fallback and region only apply to direct sends; a chat keeps its own service.
        ...(a.to && SERVICE !== "auto" ? ["--service", SERVICE] : []),
        ...(a.to && !SMS_FALLBACK ? ["--no-sms-fallback"] : []),
        ...(a.to && REGION ? ["--region", REGION] : []),
      ];
    },
  },
];

function checkArgs(tool, args) {
  for (const [key, schema] of Object.entries(tool.inputSchema.properties)) {
    const v = args[key];
    if (v === undefined || schema.type !== "integer") continue;
    if (!Number.isInteger(v) || v < 1 || (schema.maximum && v > schema.maximum)) {
      throw new Error(
        `${key} must be a whole number from 1${schema.maximum ? ` to ${schema.maximum}` : ""}.`,
      );
    }
  }
  for (const key of tool.inputSchema.required ?? []) {
    if (args[key] === undefined) throw new Error(`${key} is required.`);
  }
}

function run(args, timeout) {
  return new Promise((resolve, reject) => {
    execFile(BIN, [...args, "--json"], { timeout, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err?.code === "ENOENT") {
        reject(
          new Error(
            `imsg isn't installed on this Mac (looked for "${BIN}"). Install it with \`brew install steipete/tap/imsg\` (macOS 14+), or set "imsg command" in the plugin's settings.`,
          ),
        );
      } else if (err) {
        const detail = [stderr, stdout]
          .map((s) => s.trim())
          .filter(Boolean)
          .join("\n");
        reject(new Error(detail || err.message));
      } else resolve(stdout);
    });
  });
}

/** `--json` prints one object per line. */
function parseLines(stdout) {
  const rows = [];
  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {
      rows.push(line);
    }
  }
  return rows;
}

async function callTool(name, args = {}) {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return { content: [{ type: "text", text: `Unknown tool ${name}` }], isError: true };
  try {
    checkArgs(tool, args);
    let rows = parseLines(await run(tool.args(args), tool.timeoutMs ?? 60_000));
    if (tool.filter) rows = tool.filter(rows, args);
    let text = JSON.stringify(rows.length === 1 && !tool.filter ? rows[0] : rows, null, 2);
    if (text.length > MAX_OUTPUT) {
      text = `${text.slice(0, MAX_OUTPUT)}\n… (truncated; ask for fewer with limit or a date range)`;
    }
    return { content: [{ type: "text", text }] };
  } catch (err) {
    return {
      content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
      isError: true,
    };
  }
}

// --- MCP over stdio ---

const send = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...msg })}\n`);

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications (initialized, cancelled)
  switch (method) {
    case "initialize":
      return send({
        id,
        result: {
          protocolVersion: params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "tagent-imessage", version: "0.1.0" },
        },
      });
    case "ping":
      return send({ id, result: {} });
    case "tools/list":
      return send({
        id,
        result: { tools: tools.map(({ args: _a, filter: _f, timeoutMs: _t, ...t }) => t) },
      });
    case "tools/call":
      return send({ id, result: await callTool(params?.name, params?.arguments ?? {}) });
    default:
      return send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: "Parse error" } });
  }
  handle(msg).catch((err) => send({ id: msg.id ?? null, error: { code: -32603, message: String(err) } }));
});
