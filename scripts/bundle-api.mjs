// Joins api.yml and the service files that share its ReadMe definition into build/api.json.
// ReadMe keeps one definition per id, so these files must be uploaded together: uploading one of
// them on its own under the api.yml id would remove the methods of all the others.
//
//   npm install --no-save js-yaml@4.3.3
//   node scripts/bundle-api.mjs
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import yaml from 'js-yaml';

// In the order of the sections in the ReadMe sidebar
const BUNDLED = [
  'authService.yml',
  'usersService.yml',
  'tasksService.yml',
  'filesService.yml',
  'groupService.yml',
  'search.yml',
  'fileimport.yml',
  'appService.yml',
  'emailService.yml',
  'historyService.yml',
];

// Not published to ReadMe
const UNPUBLISHED = ['import.yml'];

// JSON_SCHEMA keeps dates in examples as strings
const load = (file) => yaml.load(fs.readFileSync(`schemas/${file}`, 'utf8'), { schema: yaml.JSON_SCHEMA });

const problems = [];

const workflow = fs.readFileSync('.github/workflows/rdme-openapi.yml', 'utf8');
for (const file of fs.readdirSync('schemas').filter((name) => name.endsWith('.yml'))) {
  const uploadedAlone = workflow.includes(`openapi schemas/${file} `);
  const bundled = file === 'api.yml' || BUNDLED.includes(file);
  if (UNPUBLISHED.includes(file) ? uploadedAlone || bundled : uploadedAlone === bundled) {
    problems.push(`${file} must be published exactly once: in BUNDLED or by its own upload step`);
  }
}

const api = load('api.yml');
api.tags = [];
api.paths = {};

for (const file of BUNDLED) {
  const spec = load(file);
  if (spec.openapi !== api.openapi) problems.push(`${file}: openapi must be ${api.openapi}`);
  if (!isDeepStrictEqual(spec.servers, api.servers)) problems.push(`${file}: servers differ from api.yml`);

  api.tags.push(...(spec.tags ?? []));

  for (const [path, item] of Object.entries(spec.paths)) {
    if (path in api.paths) problems.push(`${file}: ${path} is already described in another file`);
    api.paths[path] = item;
  }

  for (const [section, components] of Object.entries(spec.components ?? {})) {
    api.components[section] ??= {};
    for (const [name, component] of Object.entries(components)) {
      const existing = api.components[section][name];
      if (existing && !isDeepStrictEqual(existing, component)) {
        problems.push(`${file}: components.${section}.${name} differs from the one in another file, rename it`);
      }
      api.components[section][name] = component;
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/api.json', JSON.stringify(api, null, 2));
console.log(`build/api.json: ${Object.keys(api.paths).length} paths from ${BUNDLED.length} files`);
