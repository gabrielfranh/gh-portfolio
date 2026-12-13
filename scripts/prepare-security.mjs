import { readFile, writeFile, readdir } from 'node:fs/promises';
const headers = JSON.parse(await readFile('security/headers.json', 'utf8'));
await writeFile('public/_headers', `/*\n${Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`).join('\n')}\n`);
for (const file of await readdir('public', { recursive: true })) {
  if (/(^|\/)\.env|\.(pdf|pem|key|p12|pfx|map)$/i.test(file)) {
    throw new Error(`Private or sensitive public asset: ${file}`);
  }
}
console.log('Security headers generated; public assets checked.');
