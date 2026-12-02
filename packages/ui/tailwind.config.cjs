/** Configuration Tailwind de Storybook : mêmes jetons que les applications. */
module.exports = {
  presets: [require("@collectam/tokens/tailwind-preset")],
  content: ["./src/**/*.{ts,tsx}", "./.storybook/**/*.{ts,tsx}"],
};
