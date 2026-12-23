import {writeFile} from 'node:fs/promises';
const get=async url=>{const r=await fetch(url);if(!r.ok)throw new Error('Riot Data Dragon: '+r.status);return r.json();};
const [version]=process.argv[2]?[process.argv[2]]:await get('https://ddragon.leagueoflegends.com/api/versions.json');
const data=await get(`https://ddragon.leagueoflegends.com/cdn/${version}/data/ko_KR/champion.json`);
const champions=Object.values(data.data).map(c=>({id:c.id,name:c.name,title:c.title.trim(),roles:c.tags,image:c.image.full})).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
if(champions.length<100||champions.some(c=>!c.id||!c.name||!c.title||!c.roles?.length||!c.image))throw new Error('Incomplete champion data');
await writeFile(new URL('../src/data/champions.js',import.meta.url),`// Riot Data Dragon ko_KR. Refresh with scripts/update-champions.mjs.
export const championVersion=${JSON.stringify(version)};
export const champions=${JSON.stringify(champions)};
`);
console.log('Updated',champions.length,'champions to',version);
