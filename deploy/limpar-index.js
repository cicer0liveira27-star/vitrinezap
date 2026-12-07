// Remove scripts do Emergent (editor visual e analytics) do index.html no build da VPS.
const fs = require("fs");
const f = process.argv[2];
let s = fs.readFileSync(f, "utf8");
s = s.replace(/^\s*<script src="https:\/\/assets\.emergent\.sh[^>]*><\/script>\s*$/m, "");
s = s.replace(/<script>(?:(?!<\/script>)[\s\S])*posthog(?:(?!<\/script>)[\s\S])*<\/script>/, "");
fs.writeFileSync(f, s);
console.log("index.html limpo:", !/emergent\.sh/.test(s) ? "ok" : "ainda há referências");
