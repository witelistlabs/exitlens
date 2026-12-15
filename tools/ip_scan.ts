/**
 * Fail the build when tracked or changed text would publish proprietary
 * methodology phrases or likely secrets. Reports path, line, and rule only.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type Rule =
  | "methodology"
  | "private-key"
  | "secret-token"
  | "discord-webhook"
  | "solana-keypair"
  | "env-file";

export type Finding = {
  path: string;
  line: number;
  rule: Rule;
};

export type ScanOptions = {
  allow?: ReadonlySet<string>;
  base?: string;
  onWarning?: (message: string) => void;
};

const FIXTURE_DIR = "test/ip-scan-fixtures";
const TEXT_EXTENSIONS = new Set([".md", ".ts", ".tsx", ".js", ".json", ".yml", ".yaml", ".txt"]);
const ENV_EXAMPLES = new Set([".env.example", ".env.sample", ".env.template", ".env.dist"]);
const LOCKFILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "pnpm-lock.yml",
  "bun.lock",
  "bun.lockb",
  "cargo.lock",
  "composer.lock",
  "gemfile.lock",
  "poetry.lock",
]);

// Joined at runtime so this source file does not contain the literals it searches for.
function words(parts: readonly string[]): string {
  return parts.join(" ");
}

function token(...parts: string[]): string {
  return parts.join("");
}

const METHODOLOGY_PHRASES = [
  words(["quality", "score"]),
  words(["hard", "gate"]),
  words(["publish", "bar"]),
  words(["scoring", "weights"]),
  words(["percentile", "threshold"]),
  words(["COT", "score"]),
  words(["publish", "at"]),
  words(["high", "confidence", "at"]),
];

const SECRET_TOKENS = [
  token("sk", "_", "live", "_"),
  token("ghp", "_"),
  token("xoxb", "-"),
  token("AK", "IA"),
];

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const DASHES = "-".repeat(5);
const PRIVATE_KEY = words(["PRIVATE", "KEY"]);

function phrasePattern(phrase: string): RegExp {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i");
}

const METHODOLOGY = METHODOLOGY_PHRASES.map(phrasePattern);
const PEM_PRIVATE = new RegExp(`${DASHES}BEGIN (?:[A-Z0-9]+ )*${PRIVATE_KEY}${DASHES}`, "i");
const PGP_PRIVATE = new RegExp(`${DASHES}BEGIN PGP ${PRIVATE_KEY} BLOCK${DASHES}`, "i");
const DISCORD_WEBHOOK = new RegExp(
  [
    "https?:\\/\\/",
    "(?:(?:canary|ptb)\\.)?",
    "discord(?:app)?\\.com",
    "\\/api\\/webhooks\\/",
    "\\d+\\/",
    "[A-Za-z0-9_-]+",
  ].join(""),
  "i",
);
const SOLANA_KEYPAIR = new RegExp(
  `(?<![${BASE58_ALPHABET}])[${BASE58_ALPHABET}]{87,88}(?![${BASE58_ALPHABET}])`,
);

export class AllowlistError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AllowlistError";
  }
}

export function normalizeRel(input: string): string | null {
  let rel = input.replace(/\\/g, "/");
  if (rel.startsWith("./")) rel = rel.slice(2);
  rel = rel.replace(/\/+/g, "/");
  if (!rel || rel === "." || rel.startsWith("/") || rel.split("/").includes("..")) return null;
  return rel;
}

function basename(rel: string): string {
  const parts = rel.split("/");
  return parts[parts.length - 1] ?? "";
}

function isUnder(rel: string, dir: string): boolean {
  return rel === dir || rel.startsWith(`${dir}/`);
}

function isLockfile(rel: string): boolean {
  const name = basename(rel).toLowerCase();
  if (LOCKFILES.has(name)) return true;
  return (
    name.endsWith(".lock") ||
    name.endsWith("-lock.json") ||
    name.endsWith("-lock.yml") ||
    name.endsWith("-lock.yaml")
  );
}

function isEnvName(name: string): boolean {
  return name === ".env" || name.startsWith(".env.");
}

function isSecretEnv(rel: string): boolean {
  const name = basename(rel);
  return isEnvName(name) && !ENV_EXAMPLES.has(name);
}

function extensionOf(rel: string): string {
  const name = basename(rel);
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "";
  return name.slice(dot).toLowerCase();
}

export function isScannedPath(relPath: string): boolean {
  const rel = normalizeRel(relPath);
  if (!rel) return false;
  const segments = rel.split("/");
  if (segments.includes("node_modules") || segments.includes(".git")) return false;
  if (isUnder(rel, FIXTURE_DIR)) return false;
  if (isLockfile(rel)) return false;
  if (isEnvName(basename(rel))) return true;
  return TEXT_EXTENSIONS.has(extensionOf(rel));
}

export function parseAllowlist(text: string): Set<string> {
  const entries = new Set<string>();
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]?.trim() ?? "";
    if (!raw || raw.startsWith("#")) continue;
    const match = /^(.*):(\d+)$/.exec(raw);
    const rel = match ? normalizeRel(match[1] ?? "") : null;
    const digits = match?.[2] ?? "";
    if (!rel || !/^[1-9]\d*$/.test(digits)) {
      throw new AllowlistError(`invalid allowlist entry on line ${i + 1}`);
    }
    entries.add(`${rel}:${Number(digits)}`);
  }
  return entries;
}

function readAllowlist(root: string): Set<string> {
  const file = path.join(root, ".ipscan-allow");
  try {
    return parseAllowlist(readFileSync(file, "utf8"));
  } catch (error) {
    if (isCode(error, "ENOENT")) return new Set();
    throw error;
  }
}

function matches(pattern: RegExp, line: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(line);
}

function ruleRank(rule: Rule): number {
  switch (rule) {
    case "methodology":
      return 0;
    case "private-key":
      return 1;
    case "secret-token":
      return 2;
    case "discord-webhook":
      return 3;
    case "solana-keypair":
      return 4;
    case "env-file":
      return 5;
    default: {
      const unknown: never = rule;
      return unknown;
    }
  }
}

function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => {
    if (a.path !== b.path) return a.path < b.path ? -1 : 1;
    if (a.line !== b.line) return a.line - b.line;
    return ruleRank(a.rule) - ruleRank(b.rule);
  });
}

export function scanText(relPath: string, content: string, allow: ReadonlySet<string> = new Set()): Finding[] {
  const rel = normalizeRel(relPath);
  if (!rel) return [];
  const findings: Finding[] = [];
  if (isSecretEnv(rel)) findings.push({ path: rel, line: 1, rule: "env-file" });
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined) continue;
    const lineNo = i + 1;
    if (METHODOLOGY.some((pattern) => matches(pattern, line))) {
      findings.push({ path: rel, line: lineNo, rule: "methodology" });
    }
    if (matches(PEM_PRIVATE, line) || matches(PGP_PRIVATE, line)) {
      findings.push({ path: rel, line: lineNo, rule: "private-key" });
    }
    if (SECRET_TOKENS.some((secret) => line.includes(secret))) {
      findings.push({ path: rel, line: lineNo, rule: "secret-token" });
    }
    if (matches(DISCORD_WEBHOOK, line)) {
      findings.push({ path: rel, line: lineNo, rule: "discord-webhook" });
    }
    if (matches(SOLANA_KEYPAIR, line)) {
      findings.push({ path: rel, line: lineNo, rule: "solana-keypair" });
    }
  }
  return sortFindings(findings.filter((finding) => !allow.has(`${finding.path}:${finding.line}`)));
}

function isCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message.split("\n")[0] ?? error.message;
  return "unknown error";
}

function gitOutput(root: string, args: readonly string[]): string {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
  });
}

function gitPaths(root: string, args: readonly string[]): string[] {
  const paths: string[] = [];
  for (const part of gitOutput(root, args).split("\0")) {
    if (!part) continue;
    const rel = normalizeRel(part);
    if (rel) paths.push(rel);
  }
  return paths;
}

function isGitWorkTree(root: string): boolean {
  try {
    return gitOutput(root, ["rev-parse", "--is-inside-work-tree"]).trim() === "true";
  } catch {
    return false;
  }
}

function walkFiles(root: string): string[] {
  const found: string[] = [];
  const visit = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const abs = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        visit(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      const rel = normalizeRel(path.relative(root, abs).split(path.sep).join("/"));
      if (rel) found.push(rel);
    }
  };
  visit(root);
  return found;
}

function addPaths(target: Set<string>, paths: readonly string[]): void {
  for (const rel of paths) target.add(rel);
}

export function listCandidatePaths(root: string, options: ScanOptions = {}): string[] {
  if (!isGitWorkTree(root)) return walkFiles(root);
  const found = new Set<string>();
  addPaths(found, gitPaths(root, ["ls-files", "-z"]));
  addPaths(found, gitPaths(root, ["ls-files", "-z", "--others", "--exclude-standard"]));
  try {
    addPaths(found, gitPaths(root, ["diff", "--name-only", "-z", "--diff-filter=d", "HEAD", "--"]));
  } catch (error) {
    options.onWarning?.(`working tree diff skipped: ${errorText(error)}`);
  }
  const base = options.base?.trim();
  if (base && /^[0-9a-f]{7,64}$/i.test(base) && !/^0+$/i.test(base)) {
    try {
      addPaths(found, gitPaths(root, ["diff", "--name-only", "-z", "--diff-filter=d", base, "--"]));
    } catch (error) {
      options.onWarning?.(`base diff skipped for ${base}: ${errorText(error)}`);
    }
  }
  return [...found];
}

function resolveInside(root: string, rel: string): string | null {
  const rootAbs = path.resolve(root);
  const abs = path.resolve(root, rel);
  if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) return null;
  return abs;
}

export function scanRepository(root: string, options: ScanOptions = {}): Finding[] {
  const allow = options.allow ?? readAllowlist(root);
  const findings: Finding[] = [];
  for (const rel of listCandidatePaths(root, options)) {
    if (!isScannedPath(rel)) continue;
    const abs = resolveInside(root, rel);
    if (!abs) continue;
    let info;
    try {
      info = lstatSync(abs);
    } catch (error) {
      if (isCode(error, "ENOENT")) continue;
      throw error;
    }
    if (!info.isFile()) continue;
    let buf: Buffer;
    try {
      buf = readFileSync(abs);
    } catch (error) {
      if (isCode(error, "ENOENT") || isCode(error, "EISDIR")) continue;
      throw error;
    }
    if (buf.includes(0)) {
      if (isSecretEnv(rel) && !allow.has(`${rel}:1`)) {
        findings.push({ path: rel, line: 1, rule: "env-file" });
      }
      continue;
    }
    findings.push(...scanText(rel, buf.toString("utf8"), allow));
  }
  return sortFindings(findings);
}

function runCli(): void {
  try {
    const base = process.env.IP_SCAN_BASE?.trim();
    const findings = scanRepository(process.cwd(), {
      base,
      onWarning: (message) => {
        console.error(`ip-scan: ${message}`);
      },
    });
    if (findings.length === 0) {
      console.log("ip-scan: clean");
      return;
    }
    console.log(`ip-scan: ${findings.length} finding(s)`);
    for (const finding of findings) {
      console.log(`${finding.path}:${finding.line} ${finding.rule}`);
    }
    process.exitCode = 1;
  } catch (error) {
    console.error(`ip-scan: ${errorText(error)}`);
    process.exitCode = 2;
  }
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  runCli();
}
