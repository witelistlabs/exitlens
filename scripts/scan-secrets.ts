import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const MAX_BYTES = 5_000_000;

const SKIP_CONTENT_EXT = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".pdf",
  ".woff",
  ".woff2",
  ".zip",
  ".gz",
  ".wasm",
]);

const ENV_ALLOW = new Set([".env.example", ".env.sample", ".env.template"]);

const SEED_WORD_COUNTS = new Set([12, 15, 18, 21, 24]);

export type Finding = {
  rule: string;
  file: string;
  line: number;
  preview: string;
};

type Rule = {
  id: string;
  pattern: RegExp;
  accept?: (match: RegExpMatchArray) => boolean;
};

const RULES: Rule[] = [
  {
    id: "pem-private-key",
    pattern: /-----BEGIN (?:(?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY|PGP PRIVATE KEY BLOCK)-----/,
  },
  {
    id: "putty-private-key",
    pattern: /PuTTY-User-Key-File-[23]:/,
  },
  {
    id: "evm-private-key",
    pattern: /(?:private[_-]?key|secret[_-]?key)\s*['"]?\s*[:=]\s*['"]?(?:0x)?[a-fA-F0-9]{64}\b/i,
  },
  {
    id: "solana-keypair",
    pattern: /\[(?:\s*\d{1,3}\s*,){63}\s*\d{1,3}\s*\]/,
    accept: (match) => {
      const nums = match[0].match(/\d{1,3}/g);
      if (!nums || nums.length !== 64) return false;
      return nums.every((part) => Number(part) <= 255);
    },
  },
  {
    id: "solana-private-key",
    pattern: /(?:private[_-]?key|secret[_-]?key|keypair)\s*['"]?\s*[:=]\s*['"]?[1-9A-HJ-NP-Za-km-z]{64,128}\b/i,
  },
  {
    id: "seed-phrase",
    pattern: /(?:mnemonic|seed(?:[_ -]?phrase)?|recovery[_ -]phrase)\s*['"]?\s*[:=]\s*['"]?((?:[a-z]{3,8} ){11,23}[a-z]{3,8})/gi,
    accept: (match) => seedPhraseOk(match[1] ?? ""),
  },
  {
    id: "seed-phrase",
    pattern: /^((?:[a-z]{3,8} ){11,23}[a-z]{3,8})$/gm,
    accept: (match) => seedPhraseOk(match[1] ?? ""),
  },
  {
    id: "api-key",
    pattern: /(?:api[_-]?key|api[_-]?secret|access[_-]?token|auth[_-]?token|secret[_-]?key|client[_-]?secret)\s*['"]?\s*[:=]\s*['"]?[A-Za-z0-9_\-./+]{16,200}/gi,
  },
  {
    id: "bearer-token",
    pattern: /\bBearer\s+[A-Za-z0-9\-._~+/]{16,200}={0,2}/gi,
  },
  {
    id: "bearer-token",
    pattern: /\bbearer[_-]?token\s*['"]?\s*[:=]\s*['"]?[A-Za-z0-9_\-./+]{16,200}/gi,
  },
  {
    id: "webhook-url",
    pattern: /https:\/\/(?:discord(?:app)?\.com\/api\/webhooks\/\d{17,20}\/[A-Za-z0-9_-]{20,200}|hooks\.slack\.com\/services\/T[A-Z0-9]{8,32}\/B[A-Z0-9]{8,32}\/[A-Za-z0-9]{16,200})/g,
  },
  {
    id: "github-token",
    pattern: /\bghp_[A-Za-z0-9]{36}\b/g,
  },
  {
    id: "github-token",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{22,200}\b/g,
  },
  {
    id: "aws-access-key",
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    id: "google-api-key",
    pattern: /\bAIza[0-9A-Za-z\-_]{35}\b/g,
  },
  {
    id: "slack-token",
    pattern: /\bxox[baprs]-[0-9A-Za-z-]{10,200}\b/g,
  },
  {
    id: "prefixed-api-key",
    pattern: /\bsk-(?:proj-)?[A-Za-z0-9]{20,200}\b/g,
  },
  {
    id: "prefixed-api-key",
    pattern: /\bsk_live_[0-9A-Za-z]{16,200}\b/g,
  },
];

export function scanPath(root: string): Finding[] {
  const abs = path.resolve(root);
  const tracked = gitTracked(abs);
  const files = tracked ? tracked.map((rel) => path.join(abs, rel)) : walk(abs);
  const findings: Finding[] = [];
  for (const file of files) findings.push(...scanFile(abs, file));
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return findings;
}

export function formatReport(findings: Finding[]): string {
  if (findings.length === 0) return "";
  return `${findings.map((finding) => `${finding.rule}\t${finding.file}:${finding.line}\t${finding.preview}`).join("\n")}\n`;
}

function seedPhraseOk(phrase: string): boolean {
  const words = phrase.trim().split(/\s+/);
  return SEED_WORD_COUNTS.has(words.length) && words.every((word) => /^[a-z]{3,8}$/i.test(word));
}

function isEnvFile(rel: string): boolean {
  const base = rel.slice(rel.lastIndexOf("/") + 1);
  if (ENV_ALLOW.has(base)) return false;
  return base === ".env" || base.startsWith(".env.");
}

function scanFile(root: string, file: string): Finding[] {
  const rel = path.relative(root, file).split(path.sep).join("/");
  const findings: Finding[] = [];
  if (isEnvFile(rel)) {
    findings.push({ rule: "committed-env-file", file: rel, line: 1, preview: rel });
  }
  if (SKIP_CONTENT_EXT.has(path.extname(file).toLowerCase())) return findings;
  let buf: Buffer;
  try {
    buf = readFileSync(file);
  } catch {
    return findings;
  }
  if (buf.length > MAX_BYTES || buf.includes(0)) return findings;
  findings.push(...scanText(rel, buf.toString("utf8")));
  return findings;
}

function scanText(file: string, text: string): Finding[] {
  const findings: Finding[] = [];
  for (const rule of RULES) {
    const flags = rule.pattern.flags.includes("g") ? rule.pattern.flags : `${rule.pattern.flags}g`;
    const re = new RegExp(rule.pattern.source, flags);
    for (const match of text.matchAll(re)) {
      if (rule.accept && !rule.accept(match)) continue;
      const index = match.index ?? 0;
      findings.push({
        rule: rule.id,
        file,
        line: text.slice(0, index).split("\n").length,
        preview: preview(match[0]),
      });
    }
  }
  return findings;
}

function preview(value: string): string {
  const compact = value.replace(/\s+/g, " ").trim();
  if (compact.startsWith("-----BEGIN ") || compact.startsWith("PuTTY-User-Key-File-")) return compact;
  if (compact.length <= 16) return compact;
  return `${compact.slice(0, 16)}…`;
}

function gitTracked(root: string): string[] | null {
  const gitEnv = { ...process.env };
  delete gitEnv.GIT_DIR;
  delete gitEnv.GIT_WORK_TREE;
  const top = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: root,
    encoding: "utf8",
    env: gitEnv,
    timeout: 15_000,
  });
  if (top.status !== 0 || !top.stdout?.trim()) return null;
  if (path.resolve(top.stdout.trim()) !== path.resolve(root)) return null;
  const listed = spawnSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "utf8",
    env: gitEnv,
    timeout: 15_000,
  });
  if (listed.status !== 0 || listed.stdout == null) return null;
  return listed.stdout.split("\0").filter((rel) => rel.length > 0);
}

function walk(root: string): string[] {
  const files: string[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) break;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === ".git" || entry.name === "node_modules" || entry.name === ".next") continue;
        stack.push(full);
        continue;
      }
      if (entry.isFile()) files.push(full);
    }
  }
  return files;
}
