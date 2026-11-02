# Paseo OpenRouter Usage Plugin

[![CI](https://github.com/nasroht/paseo-openrouter-usage/actions/workflows/ci.yml/badge.svg)](https://github.com/nasroht/paseo-openrouter-usage/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Paseo](https://img.shields.io/badge/Paseo-Plugin-purple.svg)](https://paseo.sh)

A native [Paseo](https://paseo.sh) plugin that monitors your **OpenRouter** prepaid credit balances, monthly spending limits, and API key status in real time. Displays directly in Paseo's account sidebar alongside other models/providers (Codex, Claude, etc.) and in `paseo usage ls`.

---

## Features

- **Live Credit & Budget Tracking:** Real-time visibility into your remaining prepaid USD balance and monthly budget limits.
- **Budget Window Visualizer:** Progress bars with automated tone indicators (`ok`, `warning`, `danger`) based on your quota consumption.
- **Key Health Telemetry:** Shows key label, expiration timestamp, and 30-day cumulative spend.
- **Zero-Config Discovery:** Automatically discovers your `OPENROUTER_API_KEY` from environment variables or standard config files.
- **Privacy & Security First:** Raw API keys are never stored in Paseo state; accounts are identified using one-way SHA-256 hashes.

---

## Installation

### From GitHub

Install directly using the Paseo CLI:

```bash
paseo plugin add git:github.com/nasroht/paseo-openrouter-usage
```

### From Local Source (Development)

Clone this repository and add the directory path:

```bash
git clone https://github.com/nasroht/paseo-openrouter-usage.git
paseo plugin add "./paseo-openrouter-usage"
```

---

## Configuration

The plugin automatically detects your OpenRouter key from any of the following locations:

1. **Environment Variable:**
   ```bash
   export OPENROUTER_API_KEY="sk-or-v1-..."
   ```

2. **Configuration File:**
   In `~/.config/openrouter/key` or `~/.config/vibesetup/secrets.env`:
   ```env
   OPENROUTER_API_KEY=sk-or-v1-...
   ```

---

## Usage

### In the Paseo UI
Open your Paseo Desktop App or Web UI (`http://<host>:6767`). The **OpenRouter** balance card and monthly budget bar will appear in the left sidebar alongside your other providers.

### In the CLI

List all account quotas and balances:
```bash
paseo usage ls --refresh
```

Example output:
```text
REPORT ID            SOURCE      ACCOUNT     STATUS     USAGE                                   FETCHED
openrouter:ca7ebf... OpenRouter  OpenRouter  available  Monthly Budget: 0.01% used, 99.99% left 2026-11-02T19:50:24Z
                                                        Remaining: 9.9994 remaining, 10 limit   
codex:c14ee3b0...    Codex       user@...    available  Weekly: 99% used, 1% remaining          2026-11-02T19:50:24Z
```

Inspect detailed key metadata:
```bash
paseo usage inspect <report-id>
```

Example output:
```text
Report ID: openrouter:ca7ebfb0...
Source: OpenRouter
Status: available
Plan: Prepaid
Windows:
  Monthly Budget: 0.01% used, 99.99% remaining [credit_limit]
    Resets: 2026-12-01T00:00:00.000Z
Balances:
  Remaining: 9.9994 remaining, 10.00 limit (usd) [remaining_credits]
Details:
  Key: my-openrouter-key
  Expires: 2026-12-02
  30-Day Spend: $0.0006
```

---

## Development & Testing

Run unit tests offline (100% mocked without hitting the network):

```bash
npm test
```

Run TypeScript type check:

```bash
npm run typecheck
```

---

## License

[MIT](LICENSE) © 2026 nasroht
