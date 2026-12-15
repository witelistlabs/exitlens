import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { formatReport, scanPath } from "@/scripts/scan-secrets";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function assemble(parts: string[]): string {
  return parts.join("");
}

function words(count: number): string {
  return Array.from({ length: count }, () => "fakefoo").join(" ");
}

function pem(kind: string): string {
  return assemble(["-----", "BEGIN ", kind, "PRI", "VATE ", "KEY-----", "\n", "AAAA", "\n"]);
}

describe("secrets scan", () => {
  it("rejects a runtime fake secret and accepts the clean tree", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "secrets-scan-"));
    try {
      for (const file of safeFiles()) writeFileSync(path.join(dir, file.name), file.body);
      expect(scanPath(dir)).toEqual([]);

      const secrets = secretFiles();
      for (const file of secrets) writeFileSync(path.join(dir, file.name), file.body);
      const findings = scanPath(dir);
      const got = [...new Set(findings.map((finding) => `${finding.rule}\t${finding.file}`))].sort();
      const want = [...new Set(secrets.map((file) => `${file.rule}\t${file.name}`))].sort();
      expect(got).toEqual(want);
      console.log(`negative test: fake secret was caught\n${formatReport(findings).trimEnd()}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const clean = scanPath(repoRoot);
    expect(clean).toEqual([]);
    console.log("clean tree: no secrets");
  });
});

function safeFiles(): Array<{ name: string; body: string }> {
  return [
    { name: "note.txt", body: "This file is clean.\nBearer token\nSee the docs.\n" },
    { name: "hash.txt", body: `hash ${assemble(["0x", "ab".repeat(32)])}\n` },
    { name: "address.txt", body: `address ${"z".repeat(44)}\n${"z".repeat(88)}\n` },
    { name: "blank.txt", body: "API_KEY=\nprivate_key=\n" },
    { name: ".env.example", body: "API_KEY=\n" },
    { name: "eleven.txt", body: `${words(11)}\n` },
    { name: "thirteen.txt", body: `${words(13)}\n` },
    { name: "short-mnemonic.txt", body: `mnemonic=${words(11)}\n` },
  ];
}

function secretFiles(): Array<{ name: string; body: string; rule: string }> {
  const token = "NOTAREALKEY".repeat(2);
  return [
    { name: "rsa.pem", rule: "pem-private-key", body: pem("RSA ") },
    { name: "pkcs8.pem", rule: "pem-private-key", body: pem("") },
    { name: "openssh.pem", rule: "pem-private-key", body: pem("OPENSSH ") },
    { name: "pgp.pem", rule: "pem-private-key", body: assemble(["-----", "BEGIN ", "PGP ", "PRI", "VATE ", "KEY ", "BLOCK-----", "\n"]) },
    { name: "putty.txt", rule: "putty-private-key", body: assemble(["PuTTY-", "User-", "Key-", "File-2: ", "ssh-rsa\n"]) },
    { name: "evm.txt", rule: "evm-private-key", body: `private_key=${assemble(["0x", "ab".repeat(32)])}\n` },
    { name: "solana-array.txt", rule: "solana-keypair", body: `[${Array.from({ length: 64 }, () => "7").join(", ")}]\n` },
    { name: "solana-b58.txt", rule: "solana-private-key", body: `private_key=${"z".repeat(88)}\n` },
    { name: "mnemonic.txt", rule: "seed-phrase", body: `mnemonic=${words(12)}\n` },
    { name: "phrase.txt", rule: "seed-phrase", body: `${words(24)}\n` },
    { name: "api.txt", rule: "api-key", body: `api_key=${token}\n` },
    { name: "bearer.txt", rule: "bearer-token", body: `Authorization: Bearer ${"ZmFr".repeat(6)}\n` },
    { name: "bearer-assign.txt", rule: "bearer-token", body: `bearer_token=${token}\n` },
    { name: "slack-hook.txt", rule: "webhook-url", body: `${slackWebhook()}\n` },
    { name: "discord-hook.txt", rule: "webhook-url", body: `${discordWebhook("discord.com/")}\n` },
    { name: "discordapp-hook.txt", rule: "webhook-url", body: `${discordWebhook("discordapp.com/")}\n` },
    { name: ".env", rule: "committed-env-file", body: "OK=1\n" },
    { name: "ghp.txt", rule: "github-token", body: `${assemble(["gh", "p_", "a".repeat(36)])}\n` },
    { name: "github-pat.txt", rule: "github-token", body: `${assemble(["github_", "pat_", "a".repeat(22)])}\n` },
    { name: "aws.txt", rule: "aws-access-key", body: `${assemble(["AK", "IA", "0".repeat(16)])}\n` },
    { name: "google.txt", rule: "google-api-key", body: `${assemble(["AI", "za", "a".repeat(35)])}\n` },
    { name: "slack-token.txt", rule: "slack-token", body: `${assemble(["xo", "xb-", "1".repeat(12)])}\n` },
    { name: "openai.txt", rule: "prefixed-api-key", body: `${assemble(["s", "k-", "a".repeat(20)])}\n` },
    { name: "stripe.txt", rule: "prefixed-api-key", body: `${assemble(["sk_", "live_", "a".repeat(16)])}\n` },
  ];
}

function slackWebhook(): string {
  return assemble([
    "https://",
    "hooks.slack.com/",
    "services/",
    "T",
    "FAKEFAKE",
    "/",
    "B",
    "FAKEFAKE",
    "/",
    "C".repeat(16),
  ]);
}

function discordWebhook(host: string): string {
  return assemble(["https://", host, "api/", "webhooks/", "1".repeat(18), "/", "A".repeat(24)]);
}
