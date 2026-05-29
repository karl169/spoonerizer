# spoonerizer

Project agent guidelines.


  ## Secrets handling — HARD RULE (never put secret values in chat)

  API keys, tokens, webhook secrets, and passwords must NEVER be typed, pasted, echoed, or displayed in ANY chat window — not by the user, not by the agent. The instant a secret's characters appear in a chat, it is COMPROMISED and must be rotated. Secrets only ever go into Replit Secrets via the secure "add a Replit Secret" prompt (where the value stays hidden); apps read them from `process.env`. Refer to secrets only by their NAME (e.g. `RESEND_API_KEY`), never their value. If you ever print or echo a secret value, STOP and tell the user immediately so they can rotate it.
  