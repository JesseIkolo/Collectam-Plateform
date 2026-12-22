import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.tsx"],
  framework: { name: "@storybook/react-vite", options: {} },
  // Aucune télémétrie envoyée à Storybook.
  core: { disableTelemetry: true },
};

export default config;
