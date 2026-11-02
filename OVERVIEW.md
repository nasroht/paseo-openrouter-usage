# OpenRouter Usage Source for Paseo

Track your OpenRouter prepaid credits, monthly spending caps, and key usage directly inside Paseo's Desktop App, Web UI, and CLI.

## Capabilities

- **Live Credit & Budget Tracking:** Real-time visibility into your remaining OpenRouter credits and monthly budget limits.
- **Budget Window Indicators:** Displays a utilization percentage bar with color-coded tone indicators (`ok`, `warning`, `danger`) based on current spend.
- **Key Telemetry:** Shows key label, expiration date, and 30-day rolling spend.
- **Native Paseo Integration:** Seamlessly populates `paseo usage ls` and the Paseo account sidebar alongside other providers like Codex and Claude.
- **Zero-Config Discovery:** Automatically discovers your `OPENROUTER_API_KEY` from environment variables, `~/.config/openrouter/key`, or `~/.config/vibesetup/secrets.env`.

## Setup

Set your OpenRouter API key using either of the following methods:

1. **Environment Variable:**
   ```bash
   export OPENROUTER_API_KEY="sk-or-v1-..."
   ```

2. **Configuration File:**
   Add `OPENROUTER_API_KEY=sk-or-v1-...` to `~/.config/openrouter/key` or `~/.config/vibesetup/secrets.env`.
