import { mkdirSync, copyFileSync, rmSync } from 'node:fs';
const files = ['index.html','services.html','service.html','contact.html','admin.html','404.html',
  'styles.css','admin.css','favicon.svg','_headers',
  'lang-en.js','lang-ckb.js','lang-ar.js','common.js','site.js','admin.js','admin-content.js'];
rmSync('public', { recursive: true, force: true });
mkdirSync('public');
for (const f of files) copyFileSync(f, 'public/' + f);
console.log('Copied ' + files.length + ' website files into public/');
