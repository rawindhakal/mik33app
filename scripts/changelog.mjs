// Writes CHANGELOG.md entries. Usage:
//   node scripts/changelog.mjs add                 prepend the release in version.json
//   node scripts/changelog.mjs rebuild <api-url>   rebuild from a live /api/version response
//   node scripts/changelog.mjs notes <version>     print one entry's notes
import fs from 'fs';

const FILE = 'CHANGELOG.md';
const HEAD = '# Changelog\n\nEvery mig33 release, newest first. Written by `scripts/release.sh`.\n';
const entry = (r) => `\n## v${r.version} (build ${r.buildNumber}) — ${String(r.releasedAt).slice(0, 10)}\n\n${r.notes}\n`;
const read = () => (fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : HEAD);
const [cmd, arg] = process.argv.slice(2);

if (cmd === 'add') {
  const r = JSON.parse(fs.readFileSync('version.json', 'utf8'));
  const sections = read().split(/(?=\n## v)/).slice(1).filter((s) => !s.startsWith(`\n## v${r.version} `));
  fs.writeFileSync(FILE, HEAD + entry(r) + sections.join(''));
} else if (cmd === 'rebuild') {
  const data = await (await fetch(arg)).json();
  const list = [...data.history].sort((a, b) => b.buildNumber - a.buildNumber);
  fs.writeFileSync(FILE, HEAD + list.map(entry).join(''));
} else if (cmd === 'notes') {
  const section = read().split(/(?=\n## v)/).find((s) => s.startsWith(`\n## v${arg} `));
  if (!section) process.exit(1);
  console.log(section.trim().split('\n').slice(2).join('\n'));
} else {
  console.error('Usage: changelog.mjs add | rebuild <url> | notes <version>');
  process.exit(1);
}
