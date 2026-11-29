#!/usr/bin/env node
// Secret scanner (DATA_AND_SAFETY.md §8). Exits 1 on any finding.
//
// Scans:
//   1. Every tracked file, plus untracked files that are not git-ignored
//      (so new work is checked before it is ever committed).
//   2. The full patch history: `git log -p --all`.
//   3. File names: any .env file other than .env.example that is tracked or would be committed.
//
// Matched values are never printed, only file/line and the rule name,
// so the scanner cannot itself leak a key into logs.

import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const RULES = [
  { name: "openai-style key (sk-…)", re: /sk-[A-Za-z0-9_-]{16,}/ },
  {
    // A real-looking value after LITELLM_API_KEY=. Placeholders ("your-…", "<…>",
    // "$VAR", backtick-quoted mentions in docs) are not flagged.
    name: "LITELLM_API_KEY assignment",
    re: /LITELLM_API_KEY\s*=\s*["']?(?!your-|<|\$|`|["']?\s*$)[A-Za-z0-9_\-./+]{8,}/,
  },
  { name: "Bearer token", re: /Bearer\s+[A-Za-z0-9._-]{20,}/ },
];

const ALLOWED_ENV_FILE = /(^|[\\/])\.env\.example$/;
const ENV_FILE = /(^|[\\/])\.env(\..+)?$/;
const MAX_BYTES = 20_000_000; // snapshots can be several MB; scan them too

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}

const findings = [];

// 1. Working-tree files that are tracked or would be committed.
const files = [
  ...git(["ls-files"]).split("\n"),
  ...git(["ls-files", "--others", "--exclude-standard"]).split("\n"),
].filter(Boolean);

for (const file of files) {
  if (ENV_FILE.test(file) && !ALLOWED_ENV_FILE.test(file)) {
    findings.push(`${file}: .env file must never be committed`);
    continue;
  }
  let text;
  try {
    if (statSync(file).size > MAX_BYTES) continue;
    text = readFileSync(file, "utf8");
  } catch {
    continue; // deleted in the working tree, or unreadable
  }
  const isExample = ALLOWED_ENV_FILE.test(file);
  text.split(/\r?\n/).forEach((line, i) => {
    for (const rule of RULES) {
      if (isExample && rule.name.startsWith("LITELLM")) continue;
      if (rule.re.test(line)) findings.push(`${file}:${i + 1}: ${rule.name}`);
    }
  });
}

// 2. Full history, added lines only.
const history = git(["log", "-p", "--all", "--no-color", "--format=commit %H"]);
let commit = "";
let currentFile = "";
for (const line of history.split("\n")) {
  if (line.startsWith("commit ")) commit = line.slice(7, 15);
  else if (line.startsWith("+++ b/")) currentFile = line.slice(6);
  else if (line.startsWith("+") && !line.startsWith("+++")) {
    if (ENV_FILE.test(currentFile) && !ALLOWED_ENV_FILE.test(currentFile)) {
      findings.push(`history ${commit} ${currentFile}: .env file in history`);
      continue;
    }
    for (const rule of RULES) {
      if (ALLOWED_ENV_FILE.test(currentFile) && rule.name.startsWith("LITELLM")) continue;
      if (rule.re.test(line)) findings.push(`history ${commit} ${currentFile}: ${rule.name}`);
    }
  }
}

const unique = [...new Set(findings)];
if (unique.length > 0) {
  console.error(`scan-secrets: ${unique.length} finding(s)`);
  for (const f of unique) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`scan-secrets: 0 findings (${files.length} files, full git history)`);
