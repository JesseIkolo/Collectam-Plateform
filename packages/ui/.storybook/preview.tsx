import type { Preview } from "@storybook/react-vite";
import "./preview.css";

const preview: Preview = {
  parameters: {
    layout: "centered",
    backgrounds: { disable: true },
    controls: { matchers: { color: /(background|color)$/i } },
  },
  globalTypes: {
    theme: {
      description: "Mode clair ou sombre",
      toolbar: { title: "Thème", icon: "contrast", items: [{ value: "light", title: "Clair" }, { value: "dark", title: "Sombre" }], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: "light" },
  decorators: [
    (Story, context) => (
      <div data-theme={context.globals.theme} className="bg-canvas p-32 text-primary" style={{ minWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
};

export default preview;
