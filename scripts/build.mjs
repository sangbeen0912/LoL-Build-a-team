import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
await mkdir(resolve(root, 'dist'), { recursive: true });
for (const file of ['index.html', 'favicon.svg', 'src']) await cp(resolve(root, file), resolve(root, 'dist', file), { recursive: true });
await cp(resolve(root, 'public'), resolve(root, 'dist'), { recursive: true });
let config = {};
if (process.env.FIREBASE_CONFIG) config = JSON.parse(process.env.FIREBASE_CONFIG);
else {
  try { config = JSON.parse(await readFile(resolve(root, 'firebase.config.local.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; config = JSON.parse(await readFile(resolve(root, 'firebase.config.json'), 'utf8')); }
}
const allowed = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'databaseId'];
if (Object.keys(config).some(key => !allowed.includes(key))) throw new Error('Firebase 웹 설정에 허용되지 않은 키가 있습니다. 서비스 계정 비밀키는 사용할 수 없습니다.');
await writeFile(resolve(root, 'dist/firebase.config.json'), JSON.stringify(config, null, 2));
console.log(`Build complete: ${resolve(root, 'dist')} (${config.projectId ? 'Firebase connected' : 'local demo mode'})`);
