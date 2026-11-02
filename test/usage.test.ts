import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fetchUsage, discover, readOpenRouterKey, formatExpiresIn } from "../server/usage.ts";

describe("OpenRouter Usage Plugin", () => {
  const originalEnv = process.env.OPENROUTER_API_KEY;

  beforeEach(() => {
    delete process.env.OPENROUTER_API_KEY;
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.OPENROUTER_API_KEY = originalEnv;
    } else {
      delete process.env.OPENROUTER_API_KEY;
    }
  });

  describe("formatExpiresIn", () => {
    it("returns 'Never' when expiresAt is null or undefined", () => {
      assert.strictEqual(formatExpiresIn(null), "Never");
      assert.strictEqual(formatExpiresIn(undefined), "Never");
      assert.strictEqual(formatExpiresIn("invalid-date"), "Never");
    });

    it("formats future expiry as days until expiry", () => {
      const now = new Date("2026-11-02T12:00:00Z");
      const in30Days = new Date("2026-12-02T12:00:00Z").toISOString();
      assert.strictEqual(formatExpiresIn(in30Days, now), "30 days");

      const in1Day = new Date("2026-11-03T10:00:00Z").toISOString();
      assert.strictEqual(formatExpiresIn(in1Day, now), "1 day");
    });

    it("returns 'Expired' for dates in the past", () => {
      const now = new Date("2026-11-02T12:00:00Z");
      const inPast = new Date("2026-11-01T12:00:00Z").toISOString();
      assert.strictEqual(formatExpiresIn(inPast, now), "Expired");
    });
  });

  describe("readOpenRouterKey & discover", () => {
    it("discovers key from environment variable", async () => {
      process.env.OPENROUTER_API_KEY = "mock-openrouter-test-key-12345";
      const result = await readOpenRouterKey();
      assert.ok(result);
      assert.strictEqual(result!.key, "mock-openrouter-test-key-12345");
      assert.strictEqual(result!.source, "env:OPENROUTER_API_KEY");

      const accounts = await discover();
      assert.strictEqual(accounts.length, 1);
      assert.strictEqual(accounts[0].label, "OpenRouter");
      assert.strictEqual(accounts[0].harness, "OpenRouter");
      // Key must never be raw in the account key or input
      assert.doesNotMatch(accounts[0].key, /mock-openrouter/);
    });

    it("returns empty array if no key is configured", async () => {
      const accounts = await discover();
      assert.ok(Array.isArray(accounts));
    });
  });

  describe("fetchUsage", () => {
    it("parses active budget and credit balance correctly", async () => {
      process.env.OPENROUTER_API_KEY = "mock-openrouter-active-key";

      const mockResponse = {
        data: {
          label: "production-backup-key",
          limit: 10.0,
          limit_remaining: 8.5,
          limit_reset: "monthly",
          usage: 1.5,
          usage_monthly: 1.5,
          is_free_tier: false,
          expires_at: "2027-01-01T00:00:00.000Z",
          budgets: [
            {
              limit_usd: 10.0,
              spend_usd: 1.5,
              remaining_usd: 8.5,
              reset_interval: "monthly",
              resets_at: "2026-12-01T00:00:00.000Z",
            },
          ],
        },
      };

      const mockFetch = async () =>
        new Response(JSON.stringify(mockResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });

      const report = await fetchUsage({ source: "env", keyHash: "abc" }, mockFetch as unknown as typeof fetch);

      assert.strictEqual(report.status, "available");
      if (report.status === "available") {
        assert.strictEqual(report.planLabel, "Prepaid");

        // Window verification
        assert.strictEqual(report.windows.length, 1);
        const win = report.windows[0];
        assert.strictEqual(win.id, "credit_limit");
        assert.strictEqual(win.label, "Monthly Budget");
        assert.strictEqual(win.usedPct, 15);
        assert.strictEqual(win.remainingPct, 85);
        assert.strictEqual(win.resetsAt, "2026-12-01T00:00:00.000Z");

        // Balance verification
        assert.ok(report.balances && report.balances.length > 0);
        const bal = report.balances![0];
        assert.strictEqual(bal.remaining, 8.5);
        assert.strictEqual(bal.limit, 10.0);
        assert.strictEqual(bal.unit, "usd");

        // Details verification
        assert.ok(report.details && report.details.length >= 2);
        const keyDetail = report.details!.find((d) => d.id === "key_name");
        assert.ok(keyDetail);
        assert.strictEqual(keyDetail!.value, "production-backup-key");
      }
    });

    it("masks default sk-or- key labels into clean tail indicators", async () => {
      process.env.OPENROUTER_API_KEY = "mock-openrouter-masked";

      const mockResponse = {
        data: {
          label: "sk-or-v1-97c...7ea",
          limit: 10.0,
          limit_remaining: 10.0,
          usage: 0,
        },
      };

      const mockFetch = async () =>
        new Response(JSON.stringify(mockResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });

      const report = await fetchUsage({ source: "env", keyHash: "abc" }, mockFetch as unknown as typeof fetch);

      assert.strictEqual(report.status, "available");
      if (report.status === "available") {
        const keyDetail = report.details!.find((d) => d.id === "key_name");
        assert.ok(keyDetail);
        assert.strictEqual(keyDetail!.value, "•••• 7ea");
      }
    });

    it("handles unmetered / unlimited key", async () => {
      process.env.OPENROUTER_API_KEY = "mock-openrouter-unmetered";

      const mockResponse = {
        data: {
          label: "unlimited-key",
          limit: null,
          limit_remaining: null,
          usage: 0.25,
          usage_monthly: 0.25,
          is_free_tier: false,
          expires_at: null,
        },
      };

      const mockFetch = async () =>
        new Response(JSON.stringify(mockResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });

      const report = await fetchUsage({ source: "env", keyHash: "abc" }, mockFetch as unknown as typeof fetch);

      assert.strictEqual(report.status, "available");
      if (report.status === "available") {
        assert.strictEqual(report.windows.length, 0); // No budget limit window
        assert.strictEqual(report.balances?.length, 0); // No remaining credit cap
      }
    });

    it("returns rejected problem on 401 Unauthorized", async () => {
      process.env.OPENROUTER_API_KEY = "mock-openrouter-invalid";

      const mockFetch = async () =>
        new Response("Unauthorized", {
          status: 401,
        });

      const report = await fetchUsage({ source: "env", keyHash: "abc" }, mockFetch as unknown as typeof fetch);

      assert.strictEqual(report.status, "unavailable");
      if (report.status === "unavailable") {
        assert.strictEqual(report.problem.kind, "rejected");
        if (report.problem.kind === "rejected") {
          assert.strictEqual(report.problem.status, 401);
        }
      }
    });
  });
});
