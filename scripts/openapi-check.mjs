import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const specPath = resolve('apps/api/openapi/openapi.json');
if (!existsSync(specPath)) {
  console.log('OpenAPI snapshot is deferred until SUB-005 adds apps/api/openapi/openapi.json.');
  process.exit(0);
}
const document = JSON.parse(readFileSync(specPath, 'utf8'));
if (document.openapi !== '3.1.0') throw new Error('OpenAPI snapshot must declare version 3.1.0');
if (!document.paths || typeof document.paths !== 'object')
  throw new Error('OpenAPI snapshot has no paths object');
console.log('OpenAPI snapshot is valid JSON with OpenAPI 3.1.0 paths.');
