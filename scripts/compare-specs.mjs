// Compares the methods described in two sets of OpenAPI files, with $refs resolved.
//
//   npm install --no-save js-yaml@4.3.3
//   node scripts/compare-specs.mjs <old files, comma-separated> <new files, comma-separated>
import fs from 'node:fs';
import yaml from 'js-yaml';

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

const resolve = (doc, node, seen = []) => {
  if (Array.isArray(node)) return node.map((item) => resolve(doc, item, seen));
  if (!node || typeof node !== 'object') return typeof node === 'string' ? node.replace(/\s+/g, ' ').trim() : node;
  if (typeof node.$ref === 'string') {
    if (seen.includes(node.$ref)) return { cycle: node.$ref };
    const target = node.$ref.startsWith('#/')
      ? node.$ref.slice(2).split('/').reduce((value, key) => value?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], doc)
      : undefined;
    if (target === undefined) throw new Error(`Unresolved $ref ${node.$ref}`);
    return resolve(doc, target, [...seen, node.$ref]);
  }
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, resolve(doc, value, seen)]));
};

const flatten = (node, path = '', out = {}) => {
  if (node && typeof node === 'object' && Object.keys(node).length) {
    for (const [key, value] of Object.entries(node)) flatten(value, `${path}/${key}`, out);
  } else out[path] = JSON.stringify(node);
  return out;
};

const load = (files) => {
  const methods = new Map();
  for (const file of files.split(',')) {
    const doc = yaml.load(fs.readFileSync(file, 'utf8'), { schema: yaml.JSON_SCHEMA });
    for (const [path, item] of Object.entries(doc.paths ?? {})) {
      for (const method of METHODS.filter((name) => item[name])) {
        const key = `${method.toUpperCase()} ${path}`;
        if (methods.has(key)) throw new Error(`${key} is described twice (${file})`);
        methods.set(key, flatten(resolve(doc, { shared: item.parameters, ...item[method] })));
      }
    }
  }
  return methods;
};

const [before, after] = process.argv.slice(2).map(load);
const removed = [...before.keys()].filter((key) => !after.has(key));
const added = [...after.keys()].filter((key) => !before.has(key));
let changed = 0;

console.log(`Methods: ${before.size} -> ${after.size}`);
console.log(`\nRemoved (${removed.length})\n${removed.join('\n')}`);
console.log(`\nAdded (${added.length})\n${added.join('\n')}\n\nChanged`);
for (const [key, now] of after) {
  const was = before.get(key);
  if (!was) continue;
  const fields = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((field) => was[field] !== now[field]);
  if (!fields.length) continue;
  changed += 1;
  console.log(key);
  for (const field of fields) console.log(`  ${field}: ${was[field] ?? '(none)'} -> ${now[field] ?? '(none)'}`);
}
console.log(`\nChanged: ${changed}, identical: ${after.size - added.length - changed}`);
