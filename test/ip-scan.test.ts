import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  AllowlistError,
  isScannedPath,
  parseAllowlist,
  scanRepository,
  scanText,
  type Finding,
  type Rule,
} from "../tools/ip_scan";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, "..");
const fixtures = path.join(testDir, "ip-scan-fixtures");
const scanner = path.join(repoRoot, "tools", "ip_scan.ts");

function readText(rel: string): string {
  return fs.readFileSync(path.join(fixtures, rel), "utf8");
}

function contentLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

function keys(findings: Finding[]): string[] {
  return findings.map((finding) => `${finding.path}:${finding.line}:${finding.rule}`).sort();
}

function stamp(rel: string, lines: readonly number[], rule: Rule): string[] {
  return lines.map((line) => `${rel}:${line}:${rule}`);
}

describe("methodology and secret fixtures", () => {
  it("flags every planted methodology line, including mixed case", () => {
    const text = readText("leaks/methodology.md");
    expect(contentLines(text)).toHaveLength(11);
    const findings = scanText("leaks/methodology.md", text);
    expect(findings).toEqual(
      [3, 4, 5, 6, 7, 8, 9, 10, 11].map((line) => ({
        path: "leaks/methodology.md",
        line,
        rule: "methodology",
      })),
    );
  });

  it("flags token prefixes, webhook URLs, and private-key blocks on their own lines", () => {
    const text = readText("leaks/secrets.txt");
    const lines = contentLines(text);
    expect(lines).toHaveLength(17);
    const rules: Partial<Record<number, Rule>> = {
      1: "secret-token",
      2: "secret-token",
      3: "secret-token",
      4: "secret-token",
      5: "discord-webhook",
      6: "discord-webhook",
      7: "discord-webhook",
      8: "discord-webhook",
      9: "discord-webhook",
      10: "private-key",
      13: "private-key",
      14: "private-key",
      15: "private-key",
      16: "private-key",
      17: "private-key",
    };
    const findings = scanText("leaks/secrets.txt", text);
    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1;
      const expected = rules[lineNo];
      const got = findings.filter((finding) => finding.line === lineNo).map((finding) => finding.rule);
      expect(got, `line ${lineNo}`).toEqual(expected ? [expected] : []);
    }
  });

  it("flags 87 and 88 character base58 key material and ignores nearby lengths", () => {
    const leakText = readText("leaks/keypairs.txt");
    const leakLines = contentLines(leakText);
    expect(leakLines.map((line) => line.length)).toEqual([87, 88]);
    expect(scanText("leaks/keypairs.txt", leakText)).toEqual([
      { path: "leaks/keypairs.txt", line: 1, rule: "solana-keypair" },
      { path: "leaks/keypairs.txt", line: 2, rule: "solana-keypair" },
    ]);

    const cleanText = readText("clean/keypairs.txt");
    const cleanLines = contentLines(cleanText);
    expect(cleanLines).toHaveLength(4);
    expect(new Set(cleanLines.map((line) => line.length))).toEqual(new Set([86, 87, 89]));
    expect(cleanLines.some((line) => line.length === 88)).toBe(false);
    expect(cleanLines.some((line) => line.includes("0"))).toBe(true);
    expect(cleanLines.some((line) => line.includes("O"))).toBe(true);
    expect(scanText("clean/keypairs.txt", cleanText)).toEqual([]);
  });

  it("accepts near misses, public keys, and example env files", () => {
    const cleanRoot = path.join(fixtures, "clean");
    const texts: string[] = [];
    const visit = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) visit(abs);
        else if (entry.isFile()) texts.push(fs.readFileSync(abs, "utf8"));
      }
    };
    visit(cleanRoot);
    const combined = texts.join("\n");
    for (const sentinel of [
      "hard gateway",
      "publish attention",
      "high confidence in",
      "quality-score",
      "Scott score",
      "BEGIN PUBLIC KEY",
      "sk_test_fake",
      "ghp without",
      "xoxb without",
      "discord.com/invite",
      "945oAWsDy8DV1H9svAvj9f3gUKz6QLr7drZchUDsS7XW",
    ]) {
      expect(combined).toContain(sentinel);
    }
    for (const text of texts) {
      expect(scanText("clean/file.txt", text)).toEqual([]);
    }
    expect(scanText(".env.example", readText("clean/.env.example"))).toEqual([]);
    expect(scanText(".env", readText("leaks/.env"))).toEqual([{ path: ".env", line: 1, rule: "env-file" }]);
    expect(scanText("app/.env.local", "OK=1\n")).toEqual([{ path: "app/.env.local", line: 1, rule: "env-file" }]);
  });

  it("still scans the contents of an example env file", () => {
    const secretLine = contentLines(readText("leaks/secrets.txt"))[0] ?? "";
    expect(secretLine.length).toBeGreaterThan(0);
    expect(scanText(".env.example", `${secretLine}\n`)).toEqual([
      { path: ".env.example", line: 1, rule: "secret-token" },
    ]);
  });

  it("suppresses every rule on an allowlisted line and leaves the next line", () => {
    const text = readText("leaks/methodology.md");
    const allow = parseAllowlist("# reviewed\n\nleaks/methodology.md:3\nleaks/methodology.md:11\n");
    expect(scanText("leaks/methodology.md", text, allow).map((finding) => finding.line)).toEqual([
      4, 5, 6, 7, 8, 9, 10,
    ]);
    const untouched = parseAllowlist("other.md:3\n");
    expect(scanText("leaks/methodology.md", text, untouched).map((finding) => finding.line)).toEqual([
      3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);

    const methodLine = contentLines(text)[2] ?? "";
    const secretLine = contentLines(readText("leaks/secrets.txt"))[0] ?? "";
    const combined = `${methodLine} ${secretLine}`;
    expect(scanText("notes.txt", combined).map((finding) => finding.rule).sort()).toEqual([
      "methodology",
      "secret-token",
    ]);
    expect(scanText("notes.txt", combined, new Set(["notes.txt:1"]))).toEqual([]);
  });
});

describe("allowlist file", () => {
  it("ignores blanks and comments and accepts a windows path", () => {
    expect(parseAllowlist("# only\n\n")).toEqual(new Set());
    expect(parseAllowlist("docs\\note.md:4\r\n# comment\r\n")).toEqual(new Set(["docs/note.md:4"]));
  });

  it("rejects malformed entries", () => {
    expect(() => parseAllowlist("docs/note.md")).toThrow(AllowlistError);
    expect(() => parseAllowlist("docs/note.md:0")).toThrow(AllowlistError);
    expect(() => parseAllowlist("../secret.md:1")).toThrow(AllowlistError);
    expect(() => parseAllowlist("/etc/passwd:1")).toThrow(AllowlistError);
  });
});

describe("paths", () => {
  it("selects text extensions and committed env files, skipping lockfiles, dependencies, and fixtures", () => {
    for (const rel of [
      "README.md",
      "app/page.tsx",
      "lib/format.ts",
      "tools/ip_scan.ts",
      "package.json",
      ".github/workflows/ip-scan.yml",
      ".github/workflows/extra.yaml",
      "notes.txt",
      "app/page.js",
      ".env",
      "app/.env.local",
      ".env.example",
      "docs/clock.json",
      "src/node_modules_backup/file.ts",
      "test/ip-scan-fixtures-extra.txt",
    ]) {
      expect(isScannedPath(rel), rel).toBe(true);
    }
    for (const rel of [
      "package-lock.json",
      "nested/package-lock.json",
      "npm-shrinkwrap.json",
      "yarn.lock",
      "pnpm-lock.yaml",
      "node_modules/pkg/index.js",
      "test/ip-scan-fixtures/leaks/secrets.txt",
      "docs/file.jsx",
      "docs/file.mts",
      "LICENSE",
      "../secret.md",
    ]) {
      expect(isScannedPath(rel), rel).toBe(false);
    }
  });
});

describe("repository walk", () => {
  function withTemp(run: (dir: string) => void): void {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ip-scan-"));
    try {
      run(dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  function git(cwd: string, args: string[]): string {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "ip-scan",
        GIT_AUTHOR_EMAIL: "ip-scan@example.com",
        GIT_COMMITTER_NAME: "ip-scan",
        GIT_COMMITTER_EMAIL: "ip-scan@example.com",
      },
    });
  }

  it("walks a directory that is not a git checkout", () => {
    withTemp((dir) => {
      fs.writeFileSync(path.join(dir, "leak.md"), readText("leaks/methodology.md"));
      fs.mkdirSync(path.join(dir, "node_modules"));
      fs.writeFileSync(path.join(dir, "node_modules", "x.js"), readText("leaks/methodology.md"));
      const findings = scanRepository(dir);
      expect(findings.some((finding) => finding.path === "leak.md" && finding.rule === "methodology")).toBe(true);
      expect(findings.some((finding) => finding.path.includes("node_modules"))).toBe(false);
    });
  });

  it("scans tracked and untracked text, flags a committed env file, and skips ignored or deleted paths", () => {
    withTemp((dir) => {
      const methodology = readText("leaks/methodology.md");
      const secrets = readText("leaks/secrets.txt");
      fs.writeFileSync(path.join(dir, ".gitignore"), ".env*\n!.env.example\n");
      fs.writeFileSync(path.join(dir, "ok.txt"), "hello\n");
      fs.writeFileSync(path.join(dir, "leak.ts"), methodology);
      fs.writeFileSync(path.join(dir, "package-lock.json"), methodology);
      fs.mkdirSync(path.join(dir, "node_modules", "leftpad"), { recursive: true });
      fs.writeFileSync(path.join(dir, "node_modules", "leftpad", "index.js"), methodology);
      fs.mkdirSync(path.join(dir, "test", "ip-scan-fixtures"), { recursive: true });
      fs.writeFileSync(path.join(dir, "test", "ip-scan-fixtures", "hidden.md"), methodology);
      fs.mkdirSync(path.join(dir, "test"), { recursive: true });
      fs.writeFileSync(path.join(dir, "test", "ip-scan-fixtures-extra.txt"), methodology);
      fs.writeFileSync(path.join(dir, ".env"), "MODE=1\n");
      fs.writeFileSync(path.join(dir, ".env.local"), methodology);
      fs.writeFileSync(path.join(dir, ".env.example"), "MODE=\n");
      fs.writeFileSync(path.join(dir, "gone.txt"), "bye\n");
      git(dir, ["init", "-b", "main"]);
      git(dir, ["add", "-A"]);
      git(dir, ["add", "-f", ".env", "package-lock.json", "node_modules/leftpad/index.js"]);
      git(dir, ["-c", "commit.gpgsign=false", "commit", "-m", "init"]);
      fs.rmSync(path.join(dir, "gone.txt"));
      fs.writeFileSync(path.join(dir, "untracked.txt"), secrets);

      const warnings: string[] = [];
      const head = git(dir, ["rev-parse", "HEAD"]).trim();
      const findings = scanRepository(dir, { base: head, onWarning: (message) => warnings.push(message) });
      expect(warnings).toEqual([]);
      expect(findings.some((finding) => finding.path === "leak.ts" && finding.line === 3)).toBe(true);
      expect(findings.some((finding) => finding.path === "test/ip-scan-fixtures-extra.txt" && finding.line === 4)).toBe(
        true,
      );
      expect(findings.some((finding) => finding.path === "untracked.txt" && finding.rule === "secret-token")).toBe(
        true,
      );
      expect(findings.some((finding) => finding.path === ".env" && finding.rule === "env-file")).toBe(true);
      for (const rel of [
        "package-lock.json",
        "node_modules/leftpad/index.js",
        "test/ip-scan-fixtures/hidden.md",
        ".env.local",
        ".env.example",
        "gone.txt",
        "ok.txt",
      ]) {
        expect(findings.some((finding) => finding.path === rel), rel).toBe(false);
      }

      const missing: string[] = [];
      const still = scanRepository(dir, {
        base: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
        onWarning: (message) => missing.push(message),
      });
      expect(missing.length).toBeGreaterThan(0);
      expect(still.some((finding) => finding.path === "leak.ts")).toBe(true);

      const zeros: string[] = [];
      scanRepository(dir, {
        base: "0000000000000000000000000000000000000000",
        onWarning: (message) => zeros.push(message),
      });
      expect(zeros).toEqual([]);
    });
  });

  it("reports extension fixtures when the fixture directory is the scan root", () => {
    const secretRules: Record<number, Rule> = {
      1: "secret-token",
      2: "secret-token",
      3: "secret-token",
      4: "secret-token",
      5: "discord-webhook",
      6: "discord-webhook",
      7: "discord-webhook",
      8: "discord-webhook",
      9: "discord-webhook",
      10: "private-key",
      13: "private-key",
      14: "private-key",
      15: "private-key",
      16: "private-key",
      17: "private-key",
    };
    const precise = [
      ...stamp("leaks/.env", [1], "env-file"),
      ...stamp("leaks/keypairs.txt", [1, 2], "solana-keypair"),
      ...stamp("leaks/methodology.md", [3, 4, 5, 6, 7, 8, 9, 10, 11], "methodology"),
      ...Object.entries(secretRules).map(([line, rule]) => `leaks/secrets.txt:${line}:${rule}`),
      ...["js", "json", "ts", "tsx", "yaml", "yml"].map((ext) => `leaks/snippet.${ext}:1:methodology`),
    ];
    const findings = scanRepository(fixtures);
    expect(keys(findings)).toEqual(precise.sort());
  });
});

describe("command", () => {
  function withTemp(run: (dir: string) => void): void {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ip-scan-"));
    try {
      run(dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  function git(cwd: string, args: string[]): void {
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "ip-scan",
        GIT_AUTHOR_EMAIL: "ip-scan@example.com",
        GIT_COMMITTER_NAME: "ip-scan",
        GIT_COMMITTER_EMAIL: "ip-scan@example.com",
      },
    });
  }

  function run(cwd: string): { status: number | null; stdout: string; stderr: string } {
    const result = spawnSync(
      process.execPath,
      ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--experimental-strip-types", scanner],
      { cwd, encoding: "utf8", env: { ...process.env, IP_SCAN_BASE: "" } },
    );
    return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  }

  function init(dir: string): void {
    git(dir, ["init", "-b", "main"]);
  }

  it("exits 0 for a clean tree and 1 with path:line output that omits the line text", () => {
    withTemp((dir) => {
      init(dir);
      fs.writeFileSync(path.join(dir, "ok.txt"), "hello\n");
      git(dir, ["add", "ok.txt"]);
      git(dir, ["-c", "commit.gpgsign=false", "commit", "-m", "init"]);
      const clean = run(dir);
      expect(clean.status).toBe(0);
      expect(clean.stdout.trim()).toBe("ip-scan: clean");
      expect(clean.stderr).toBe("");

      const leak = readText("leaks/methodology.md");
      fs.writeFileSync(path.join(dir, "leak.ts"), leak);
      git(dir, ["add", "leak.ts"]);
      const failed = run(dir);
      expect(failed.status).toBe(1);
      expect(failed.stderr).toBe("");
      const report = failed.stdout.trim().split("\n");
      expect(report[0]).toBe(`ip-scan: ${report.length - 1} finding(s)`);
      for (const line of report.slice(1)) {
        expect(line).toMatch(/^leak\.ts:\d+ methodology$/);
      }
      for (const sourceLine of contentLines(leak)) {
        if (sourceLine.trim() === "") continue;
        expect(failed.stdout).not.toContain(sourceLine);
      }
    });
  });

  it("exits 2 when the allowlist is malformed and 0 when every hit is listed", () => {
    withTemp((dir) => {
      init(dir);
      fs.writeFileSync(path.join(dir, "ok.txt"), "hello\n");
      fs.writeFileSync(path.join(dir, ".ipscan-allow"), "nope\n");
      git(dir, ["add", "-A"]);
      git(dir, ["-c", "commit.gpgsign=false", "commit", "-m", "init"]);
      const broken = run(dir);
      expect(broken.status).toBe(2);
      expect(broken.stderr).toContain("invalid allowlist entry");

      fs.writeFileSync(path.join(dir, "leak.ts"), readText("leaks/methodology.md"));
      const hits = scanText("leak.ts", readText("leaks/methodology.md"));
      fs.writeFileSync(
        path.join(dir, ".ipscan-allow"),
        hits.map((finding) => `${finding.path}:${finding.line}`).join("\n") + "\n",
      );
      const allowed = run(dir);
      expect(allowed.status).toBe(0);
      expect(allowed.stdout.trim()).toBe("ip-scan: clean");
    });
  });
});

describe("this repository", () => {
  it("does not flag the scanner, this test, or the workflow", () => {
    expect(scanText("tools/ip_scan.ts", fs.readFileSync(scanner, "utf8"))).toEqual([]);
    expect(scanText("test/ip-scan.test.ts", fs.readFileSync(fileURLToPath(import.meta.url), "utf8"))).toEqual([]);
    expect(
      scanText(
        ".github/workflows/ip-scan.yml",
        fs.readFileSync(path.join(repoRoot, ".github", "workflows", "ip-scan.yml"), "utf8"),
      ),
    ).toEqual([]);
  });

  it("finds nothing in the tracked and changed tree outside the fixture directory", () => {
    expect(scanRepository(repoRoot)).toEqual([]);
  });
});
