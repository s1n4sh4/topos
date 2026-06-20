import { mkdirSync, writeFileSync } from 'node:fs';

mkdirSync('.test-dist', { recursive: true });
writeFileSync('.test-dist/package.json', '{"type":"commonjs"}\n');
