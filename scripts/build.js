const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
let html = read('index.html').replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${read('styles.css')}\n</style>`);
for (const name of ['core.js', 'app.js']) {
  html = html.replace(`<script src="${name}"></script>`, () => `<script>\n${read(name).replace(/<\/script/gi, '<\\/script')}\n</script>`);
}
fs.writeFileSync(path.join(root, 'log-viewer.html'), html);
console.log(`Built log-viewer.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB). Open it directly in your browser.`);
