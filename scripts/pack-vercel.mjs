import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("../", import.meta.url));
const files = Object.create(null);

function pack(path) {
  const source = join(root, path);
  if (statSync(source).isDirectory()) {
    for (const name of readdirSync(source).sort()) pack(`${path}/${name}`);
  } else {
    files[path] = readFileSync(source).toString("base64");
  }
}

for (const path of ["index.html", "styles.css", "assets", "projects"]) pack(path);

for (const path of ["assets/portfolio-filters.js", "assets/portfolio-filters.css"]) {
  if (!files[path]) throw new Error(`Build the browser assets before packing: ${path}`);
}

writeFileSync(join(root, "portfolio.gz"), gzipSync(JSON.stringify(files), { level: 9 }));
console.log(`Packed ${Object.keys(files).length} files into portfolio.gz.`);
