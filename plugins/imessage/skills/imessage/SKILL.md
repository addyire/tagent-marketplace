---
name: imessage
description: How to read and send iMessage/SMS for your owner with the iMessage tools, safely.
---

# iMessage

The iMessage tools run on your owner's Mac through `imsg`. They read the local Messages database and
send through Messages.app.

- Find the conversation first: `list_chats` (most recent first), then `read_messages` with its `chat_id`.
  Use `chat_details` to see a chat's participants before sending to a group.
- Prefer `chat_id` over `to` when replying in an existing conversation, so the message lands in the
  same thread. Use `to` (an E.164 phone number like `+14155551212`, an email, or a contact name) for a
  new conversation.
- Messages are private. Only read what the task needs, and don't repeat other people's messages beyond
  what your owner asked for.
- Before sending, show your owner the exact text and recipient unless they already told you what to
  send. A send can't be undone.
- If a send reports `may_have_completed`, don't retry: check the conversation with `read_messages`.
- Errors about Full Disk Access or Automation mean the Mac's permissions need fixing (System Settings
  → Privacy & Security). Tell your owner; don't retry in a loop.
