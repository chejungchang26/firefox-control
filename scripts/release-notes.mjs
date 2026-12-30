// Prints the CHANGELOG.md section of a version: node scripts/release-notes.mjs 0.2.0-beta.1
import fs from 'node:fs';

export function releaseNotes(text, version) {
  const section = text.split(/^## /m).find((s) => s.split('\n', 1)[0].trim() === version);
  const notes = section?.slice(section.indexOf('\n')).trim();
  if (!notes) throw new Error(`CHANGELOG.md has no notes for ${version}.`);
  return `${notes.replace(/^### /gm, '## ')}\n`;
}

if (import.meta.main ?? process.argv[1]?.endsWith('release-notes.mjs')) {
  process.stdout.write(releaseNotes(fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), process.argv[2]));
}
