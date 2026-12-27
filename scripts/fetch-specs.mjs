// Downloads the large real-world spec used for testing. It is too big to keep in git.
// The version is pinned so results stay comparable between runs.
import { mkdir, writeFile } from 'node:fs/promises';

const commit = '969698b2f8d0d511d3ed208a3868d0772d4f5df6';
const url = `https://raw.githubusercontent.com/github/rest-api-description/${commit}/descriptions/api.github.com/api.github.com.json`;

const response = await fetch(url);
if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
await mkdir('specs/large', { recursive: true });
await writeFile('specs/large/github.json', Buffer.from(await response.arrayBuffer()));
console.log('Saved specs/large/github.json');
