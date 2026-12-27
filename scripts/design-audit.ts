import fs from 'node:fs';
import path from 'node:path';
import { auditDesignPalette } from '../src/core/contrastCheck.ts';

const ROOT = process.cwd();

const SCAN_DIRS = [
  path.join(ROOT, 'src', 'ui'),
  path.join(ROOT, 'src', 'components', 'home'),
  path.join(ROOT, 'src', 'components', 'settings'),
];

function walkTsx(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkTsx(full));
    } else if (entry.name.endsWith('.tsx')) {
      files.push(full);
    }
  }
  return files;
}

console.log('=== smax Design System & WCAG 2.2 AA Audit ===\n');

const contrastResults = auditDesignPalette();
const contrastFailures = contrastResults.filter((r) => !r.pass);
console.log(`WCAG Contrast Pairs Checked: ${contrastResults.length}`);
console.log(`Passed: ${contrastResults.length - contrastFailures.length} | Failed: ${contrastFailures.length}\n`);

for (const r of contrastResults) {
  const status = r.pass ? 'PASS' : 'FAIL';
  console.log(
    `[${status}] (${r.mode.padEnd(5)}) ${r.name.padEnd(28)} ${r.fg} on ${r.bg} => ${r.ratio}:1 (min ${r.minRequired}:1)`
  );
}

console.log('\n=== Shared UI Touch Target & ARIA Checks ===\n');

const smallTargetHits: string[] = [];
const physicalRtlHits: string[] = [];

const smallTargetRe = /\bmin-h-(?:8|9|10|11)\b|\bmin-w-(?:8|9|10|11)\b/g;
const physicalRtlRe = /\b(?:text-left|text-right|pl-|pr-|ml-|mr-|border-l-|border-r-)\b/g;

for (const dir of SCAN_DIRS) {
  for (const file of walkTsx(dir)) {
    const rel = path.relative(ROOT, file);
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (smallTargetRe.test(line)) {
        smallTargetHits.push(`${rel}:${idx + 1} -> ${line.trim().slice(0, 90)}`);
      }
      smallTargetRe.lastIndex = 0;

      if (physicalRtlRe.test(line)) {
        physicalRtlHits.push(`${rel}:${idx + 1} -> ${line.trim().slice(0, 90)}`);
      }
      physicalRtlRe.lastIndex = 0;
    });
  }
}

console.log(`Touch targets < 48px (min-h/w-8..11) in shared dirs: ${smallTargetHits.length}`);
for (const hit of smallTargetHits.slice(0, 20)) {
  console.log(`  - ${hit}`);
}

console.log(`\nPhysical RTL-risk classes in shared dirs: ${physicalRtlHits.length}`);
for (const hit of physicalRtlHits.slice(0, 20)) {
  console.log(`  - ${hit}`);
}

if (contrastFailures.length > 0) {
  process.exitCode = 1;
}
