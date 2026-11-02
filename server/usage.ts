import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  hashAccountKey,
  unavailable,
  type UsageAccount,
  type UsageReport,
  type UsageWindow,
  type UsageBalance,
  type UsageDetail,
  toneFromUsedPct,
  balanceToneFromRemaining,
} from "@getpaseo/plugin/server/usage";
import type { Input } from "../shared/input.js";

export function formatExpiresIn(expiresAt?: string | null, now: Date = new Date()): string {
  if (!expiresAt) return "Never";
  const expDate = new Date(expiresAt);
  if (Number.isNaN(expDate.getTime())) return "Never";

  const diffMs = expDate.getTime() - now.getTime();
  if (diffMs <= 0) return "Expired";

  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return diffDays === 1 ? "1 day" : `${diffDays} days`;
}

export const openRouterKeyAuthSchema = z.object({
  data: z.object({
    label: z.string().nullish(),
    limit: z.number().nullable().optional(),
    limit_remaining: z.number().nullable().optional(),
    limit_reset: z.string().nullish(),
    usage: z.number().optional().default(0),
    usage_daily: z.number().optional().default(0),
    usage_weekly: z.number().optional().default(0),
    usage_monthly: z.number().optional().default(0),
    is_free_tier: z.boolean().optional().default(false),
    expires_at: z.string().nullish(),
    budgets: z
      .array(
        z.object({
          limit_usd: z.number().nullish(),
          spend_usd: z.number().nullish(),
          remaining_usd: z.number().nullish(),
          reset_interval: z.string().nullish(),
          resets_at: z.string().nullish(),
        }),
      )
      .nullish(),
  }),
});

export type OpenRouterKeyAuthResponse = z.infer<typeof openRouterKeyAuthSchema>;

export async function readOpenRouterKey(): Promise<{ key: string; source: string } | null> {
  // 1. Direct environment variable
  const envKey = process.env.OPENROUTER_API_KEY?.trim();
  if (envKey) {
    return { key: envKey, source: "env:OPENROUTER_API_KEY" };
  }

  // 2. Candidate secret file paths
  const home = homedir();
  const candidatePaths = [
    join(home, ".config", "vibesetup", "secrets.env"),
    join(home, ".config", "openrouter", "key"),
    join(home, ".config", "openrouter", "api_key"),
    join(home, ".openrouter", "key"),
    join(home, ".local", "share", "openrouter", "key"),
  ];

  for (const path of candidatePaths) {
    try {
      if (existsSync(path)) {
        const content = await readFile(path, "utf8");
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed.startsWith("OPENROUTER_API_KEY=")) {
            const val = trimmed
              .slice("OPENROUTER_API_KEY=".length)
              .trim()
              .replace(/^["']|["']$/g, "");
            if (val) return { key: val, source: path };
          }
        }
        const trimmed = content.trim();
        if (trimmed.startsWith("sk-or-")) {
          return { key: trimmed, source: path };
        }
      }
    } catch {
      // Ignore unreadable or missing paths
    }
  }

  return null;
}

export async function discover(): Promise<UsageAccount[]> {
  const result = await readOpenRouterKey();
  if (!result) return [];
  return [
    {
      key: hashAccountKey(`openrouter:${result.source}`),
      label: "OpenRouter",
      harness: "OpenRouter",
      input: {
        source: result.source,
        keyHash: hashAccountKey(result.key),
      },
    },
  ];
}

export async function fetchUsage(
  _input: Input,
  fetchApi: typeof fetch = fetch,
): Promise<UsageReport> {
  const auth = await readOpenRouterKey();
  if (!auth) {
    return unavailable({
      kind: "no_quota",
      detail: "No OPENROUTER_API_KEY found in environment or secrets.env",
    });
  }

  const response = await fetchApi("https://openrouter.ai/api/v1/auth/key", {
    headers: {
      Authorization: `Bearer ${auth.key}`,
      Accept: "application/json",
      "User-Agent": "paseo-openrouter-usage",
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (response.status === 401 || response.status === 403) {
    return unavailable({ kind: "rejected", status: response.status, refreshedBy: "openrouter" });
  }

  if (!response.ok) {
    throw new Error(`OpenRouter key auth API returned HTTP ${response.status}`);
  }

  const payload = await response.json();
  const parsed = openRouterKeyAuthSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(`Failed to parse OpenRouter response: ${parsed.error.message}`);
  }

  const data = parsed.data.data;
  const windows: UsageWindow[] = [];
  const balances: UsageBalance[] = [];
  const details: UsageDetail[] = [];

  const effectiveBudget = data.budgets?.[0];
  const limit = data.limit ?? effectiveBudget?.limit_usd ?? null;
  const remaining = data.limit_remaining ?? effectiveBudget?.remaining_usd ?? null;
  const spend = effectiveBudget?.spend_usd ?? data.usage_monthly ?? data.usage ?? 0;
  const resetsAt = effectiveBudget?.resets_at ?? null;

  if (limit !== null && limit !== undefined && limit > 0) {
    const usedPct = Math.min(100, Math.max(0, (spend / limit) * 100));
    const remainingPct = Math.min(100, Math.max(0, 100 - usedPct));
    const resetLabel = data.limit_reset
      ? `${data.limit_reset.charAt(0).toUpperCase() + data.limit_reset.slice(1)} Budget`
      : "Credit Budget";
    windows.push({
      id: "credit_limit",
      label: resetLabel,
      shortLabel: data.limit_reset === "monthly" ? "mo" : "lim",
      summary: true,
      usedPct,
      remainingPct,
      resetsAt,
      tone: toneFromUsedPct(usedPct),
    });
  }

  if (remaining !== null && remaining !== undefined) {
    balances.push({
      id: "remaining_credits",
      label: "Remaining",
      remaining: Number(remaining.toFixed(4)),
      limit: limit !== null ? Number(limit.toFixed(4)) : null,
      unit: "usd",
      resetsAt,
      tone: balanceToneFromRemaining(remaining),
    });
  }

  // Display friendly key name (avoid exposing sk-or- prefix or raw key strings)
  const defaultTail = data.label ? data.label.split("...").pop()?.replace(/^[.\-_]/, "") : "active";
  const displayName =
    process.env.OPENROUTER_KEY_NAME?.trim() ||
    (data.label && !data.label.startsWith("sk-or-")
      ? data.label
      : `•••• ${defaultTail || "active"}`);

  details.push({ id: "key_name", label: "Key Name", value: displayName });
  details.push({
    id: "expires_at",
    label: "Expires",
    value: formatExpiresIn(data.expires_at),
  });
  details.push({
    id: "monthly_spend",
    label: "30-Day Spend",
    value: `$${(data.usage_monthly ?? data.usage).toFixed(4)}`,
  });

  return {
    status: "available",
    planLabel: data.is_free_tier ? "Free Tier" : "Prepaid",
    windows,
    balances,
    details,
  };
}
