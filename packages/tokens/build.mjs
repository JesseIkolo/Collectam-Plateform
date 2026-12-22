// Génère tokens.css à partir de src/tokens.json (source : variables Figma).
// `node build.mjs --check` échoue si tokens.css n'est pas à jour.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const t = JSON.parse(readFileSync(join(dir, "src/tokens.json"), "utf8"));

const line = (name, value) => `  ${name}: ${value};`;
const out = [];

out.push("/* Fichier généré par build.mjs à partir de src/tokens.json. Ne pas modifier à la main. */");
out.push(":root {");
out.push("  /* Primitives */");
for (const [name, value] of Object.entries(t.primitives)) out.push(line(name, value));
out.push("\n  /* Couleurs sémantiques · mode clair */");
for (const [name, v] of Object.entries(t.semantic)) out.push(line(name, v.light));
out.push("\n  /* Espacements */");
for (const [name, v] of Object.entries(t.space)) out.push(line(`--space-${name}`, v === 0 ? "0" : `${v}px`));
out.push("\n  /* Rayons */");
for (const [name, v] of Object.entries(t.radius)) out.push(line(`--radius-${name}`, v === 0 ? "0" : `${v}px`));
out.push("\n  /* Durées d'animation */");
for (const [name, v] of Object.entries(t.duration)) out.push(line(`--duration-${name}`, `${v}ms`));
out.push("\n  /* Ombres */");
for (const [name, v] of Object.entries(t.shadow)) out.push(line(name === "focus" ? "--shadow-focus" : `--shadow-elevation-${name}`, v));
out.push("\n  /* Polices */");
out.push(line("--font-display", `"Familjen Grotesk", "IBM Plex Sans", system-ui, sans-serif`));
out.push(line("--font-sans", `"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`));
out.push("}");
out.push("");
out.push('[data-theme="dark"] {');
for (const [name, v] of Object.entries(t.semantic)) if (v.dark !== v.light) out.push(line(name, v.dark));
out.push("}");
out.push("");

const css = out.join("\n");
const target = join(dir, "tokens.css");

if (process.argv.includes("--check")) {
  let current = "";
  try { current = readFileSync(target, "utf8"); } catch {}
  if (current !== css) {
    console.error("tokens.css n'est pas à jour : lancez `npm run build -w @collectam/tokens`.");
    process.exit(1);
  }
  console.log("tokens.css est à jour.");
} else {
  writeFileSync(target, css);
  console.log(`tokens.css écrit (${css.split("\n").length} lignes).`);
}
