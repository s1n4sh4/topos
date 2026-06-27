import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

rmSync('.test-dist', { recursive: true, force: true });
mkdirSync('.test-dist', { recursive: true });
writeFileSync('.test-dist/package.json', '{"type":"commonjs"}\n');
