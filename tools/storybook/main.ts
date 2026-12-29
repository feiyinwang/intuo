import type { StorybookConfig } from "@storybook/html-vite";

export default {
  stories: ["./*.stories.ts", "../../{features,plugins}/**/*.stories.ts"],
  addons: ["@storybook/addon-docs"],
  framework: "@storybook/html-vite",
  core: { disableTelemetry: true, builder: { name: "@storybook/builder-vite", options: { viteConfigPath: null } } },
  storySorts: [{ order: ["Foundations", "Components", "Features", "Screens"] }],
  // All stories in one file, so that putting a new version online replaces a few files and not sixty.
  viteFinal: (config) => ({ ...config, build: { ...config.build, target: "esnext", rolldownOptions: { ...config.build?.rolldownOptions, output: { codeSplitting: false } } } }),
} satisfies StorybookConfig;
