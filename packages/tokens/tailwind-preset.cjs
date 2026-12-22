// Préréglage Tailwind : chaque classe pointe sur une variable CSS de tokens.css.
// Exemples : bg-surface, text-secondary, border-strong, p-16, gap-8, rounded-lg,
// text-heading-h2, shadow-elevation-2, duration-fast.
const t = require("./src/tokens.json");

const pick = (prefix) =>
  Object.fromEntries(
    Object.keys(t.semantic)
      .filter((name) => name.startsWith(`--color-${prefix}-`))
      .map((name) => [name.slice(`--color-${prefix}-`.length), `var(${name})`]),
  );

// Primitives regroupées par famille : blue-600, neutral-100…
const primitives = {};
for (const name of Object.keys(t.primitives)) {
  const m = name.match(/^--color-([a-z]+)-(\d+)$/);
  if (!m) continue;
  (primitives[m[1]] ||= {})[m[2]] = `var(${name})`;
}

const rem = (px) => `${px / 16}rem`;
const fontSize = Object.fromEntries(
  Object.entries(t.typography).map(([name, s]) => [
    name,
    [rem(s.size), { lineHeight: rem(s.lineHeight), letterSpacing: `${s.letterSpacing}em`, fontWeight: String(s.weight) }],
  ]),
);

const bg = pick("bg");
const text = pick("text");
const border = pick("border");
const icon = pick("icon");

/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      ...primitives,
      "partner-mtn": "var(--partner-mtn)",
      "partner-orange": "var(--partner-orange)",
      "state-hover": "var(--state-hover)",
      "state-pressed": "var(--state-pressed)",
    },
    spacing: {
      px: "1px",
      ...Object.fromEntries(Object.keys(t.space).map((k) => [k, `var(--space-${k})`])),
    },
    borderRadius: Object.fromEntries(Object.keys(t.radius).map((k) => [k, `var(--radius-${k})`])),
    fontFamily: {
      display: "var(--font-display)",
      sans: "var(--font-sans)",
    },
    fontSize,
    boxShadow: {
      none: "none",
      "elevation-1": "var(--shadow-elevation-1)",
      "elevation-2": "var(--shadow-elevation-2)",
      "elevation-3": "var(--shadow-elevation-3)",
      focus: "var(--shadow-focus)",
    },
    transitionDuration: Object.fromEntries(Object.keys(t.duration).map((k) => [k, `var(--duration-${k})`])),
    extend: {
      backgroundColor: bg,
      textColor: { ...text, ...Object.fromEntries(Object.entries(icon).map(([k, v]) => [`icon-${k}`, v])) },
      borderColor: { ...border, DEFAULT: "var(--color-border-default)" },
      outlineColor: border,
      ringColor: border,
      fill: { ...Object.fromEntries(Object.entries(icon).map(([k, v]) => [`icon-${k}`, v])) },
      maxWidth: { content: "1280px" },
    },
  },
};
