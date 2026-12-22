import type { Config } from "tailwindcss";
import preset from "@collectam/tokens/tailwind-preset";

export default {
  presets: [preset as Config],
  content: ["./index.html", "./src/**/*.{ts,tsx}", "../../packages/ui/src/**/*.{ts,tsx}", "../../packages/map/src/**/*.{ts,tsx}"],
} satisfies Config;
