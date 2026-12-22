/**
 * 生产构建脚本：把运行时需要的静态文件复制到 dist/。
 * 项目本身不需要打包，这个脚本只是给 Vercel 等托管平台提供统一的构建产物目录。
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ENTRIES = ['index.html', 'styles.css', 'js'];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const entry of ENTRIES) {
  fs.cpSync(path.join(ROOT, entry), path.join(DIST, entry), { recursive: true });
}

console.log('构建完成：静态文件已复制到 dist/');
