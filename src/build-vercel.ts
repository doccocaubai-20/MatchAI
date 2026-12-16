import { copyFileSync, mkdirSync, readdirSync } from "node:fs";

const directory = "dist/vercel-public";
mkdirSync(directory + "/static/media", { recursive: true });
copyFileSync("static/index.html", directory + "/index.html");
for (const name of ["ready.css", "legacy.css", "theme.css", "landing.css", "pilot.css", "favicon.svg"]) {
  copyFileSync("static/" + name, directory + "/static/" + name);
}
for (const name of readdirSync("static/media")) {
  copyFileSync("static/media/" + name, directory + "/static/media/" + name);
}
for (const name of ["app.js", "cohabitation.js", "landing.js", "pilot-ui.js", "profile-catalog.js", "match-score.js"]) {
  copyFileSync("dist/browser/" + name, directory + "/static/" + name);
}
