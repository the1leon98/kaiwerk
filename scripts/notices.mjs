// Writes THIRD-PARTY-NOTICES.txt: all packages that are part of the Windows app, with their
// licenses. Run it after every change of the dependencies: node scripts/notices.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const desktop = join(root, 'apps/desktop');
const LICENSE_FILE = /^(licen[cs]e|copying|notice|unlicense)/i;

function licenseTexts(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name))
    .map((entry) => readFileSync(join(folder, entry.name), 'utf8').replaceAll('\r\n', '\n').trim())
    .sort();
}

/** Rust packages that end up in the Windows app, without build tools and test helpers. */
function rustPackages() {
  const args = ['metadata', '--format-version', '1', '--locked'];
  args.push('--filter-platform', 'x86_64-pc-windows-msvc');
  const data = JSON.parse(
    execFileSync('cargo', args, { cwd: root, maxBuffer: 1 << 28, encoding: 'utf8' }),
  );
  const packages = new Map(data.packages.map((item) => [item.id, item]));
  const nodes = new Map(data.resolve.nodes.map((node) => [node.id, node]));
  const isMacro = (id) => packages.get(id).targets.some(({ kind }) => kind.includes('proc-macro'));
  const found = new Set();
  const open = data.workspace_members.slice();
  while (open.length > 0) {
    const id = open.pop();
    if (found.has(id)) continue;
    found.add(id);
    for (const dep of nodes.get(id).deps) {
      const isPart = dep.dep_kinds.some(({ kind }) => kind === null);
      if (isPart && !isMacro(dep.pkg)) open.push(dep.pkg);
    }
  }
  return [...found]
    .filter((id) => !data.workspace_members.includes(id))
    .map((id) => packages.get(id))
    .map(({ name, version, license, authors, repository, manifest_path: manifest }) => ({
      name,
      version,
      license: license ?? 'see text',
      source: repository ?? `https://crates.io/crates/${name}`,
      authors: authors.map((author) => author.replace(/\s*<.*>/, '')),
      texts: licenseTexts(dirname(manifest)),
    }));
}

/** Packages of the interface. Everything else in package.json is only used for development. */
function npmPackages() {
  const found = new Map();
  const open = Object.keys(
    JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8')).dependencies,
  );
  while (open.length > 0) {
    const name = open.pop();
    const folder = join(desktop, 'node_modules', name);
    if (found.has(name) || !existsSync(folder)) continue;
    const info = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    found.set(name, {
      name,
      version: info.version,
      license: info.license,
      source: `https://www.npmjs.com/package/${name}`,
      authors: [],
      texts: licenseTexts(folder),
    });
    open.push(...Object.keys(info.dependencies ?? {}));
  }
  return [...found.values()];
}

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const packages = [...npmPackages().sort(byName), ...rustPackages().sort(byName)];

// Many packages share the same text, so every text appears once.
const texts = new Map();
for (const item of packages) {
  for (const text of item.texts) texts.set(text, [...(texts.get(text) ?? []), item]);
}
const numbers = new Map([...texts.keys()].map((text, index) => [text, index + 1]));
const line = '-'.repeat(80);
const label = ({ name, version }) => `${name} ${version}`;

const out = [
  'THIRD-PARTY NOTICES',
  '',
  'KAIWERK contains the packages and data below. Their own licenses apply to them.',
  '',
  line,
  'MAP DATA',
  '',
  'Outlines of land, buildings, roads and tracks around Container Terminal Altenwerder.',
  '© OpenStreetMap contributors, https://www.openstreetmap.org/copyright',
  'Taken from Overture Maps, https://overturemaps.org, release 2026-12-16.',
  'License: Open Database License 1.0, https://opendatacommons.org/licenses/odbl/1-0/',
  'The data is available at',
  'https://github.com/the1leon98/kaiwerk/tree/main/apps/desktop/src/data',
  '',
  line,
  'PACKAGES',
  '',
  ...packages.flatMap((item) => [
    `${label(item)}: ${item.license}`,
    `  ${item.source}`,
    item.texts.length > 0
      ? `  License texts: ${item.texts.map((text) => numbers.get(text)).join(', ')}`
      : `  License text: see the source above. Authors: ${item.authors.join(', ') || 'not named'}`,
  ]),
];
for (const [text, users] of texts) {
  out.push('', line, `LICENSE TEXT ${numbers.get(text)}`, `Used by: ${users.map(label).join(', ')}`);
  out.push('', text);
}
writeFileSync(join(root, 'THIRD-PARTY-NOTICES.txt'), `${out.join('\n')}\n`);
console.log(`${packages.length} packages, ${texts.size} license texts`);
