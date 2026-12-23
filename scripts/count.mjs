// Записывает число пройденных тестов для обложки. Запускается сразу после vitest, поэтому цифра всегда настоящая.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
const r = JSON.parse(readFileSync('.tests.json', 'utf8'));
if (!r.success) process.exit(1);
writeFileSync('src/tests.json', JSON.stringify({ total: r.numPassedTests }) + '\n');
rmSync('.tests.json');
