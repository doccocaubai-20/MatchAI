import { readFileSync, writeFileSync } from "node:fs";

const template = readFileSync("browser/offline.template.html", "utf8");
// Keep the catalog and score available in the single-file demo, including
// when it is opened directly from disk without an HTTP server.
const script = '"use strict";\n' + ["profile-catalog", "match-score", "offline"]
  .map((name) => readFileSync(`dist/browser/${name}.js`, "utf8")
    .replace(/^import .* from "\.\/(profile-catalog|match-score)\.js";\r?\n/gm, "")
    .replace(/^export (?=(const|function) )/gm, ""))
  .join("\n");
writeFileSync(
  "XEM_GIAO_DIEN_OFFLINE.html",
  template.replace("<!-- ROOMMATE_OFFLINE_SCRIPT -->", () => script),
);
