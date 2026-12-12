const { execFileSync } = require("node:child_process");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const mobileRoot = path.join(repoRoot, "apps/mobile");
const iosRoot = path.join(repoRoot, "ios");
const autolinkingCli = require.resolve(
  "expo-modules-autolinking/bin/expo-modules-autolinking.js",
  { paths: [repoRoot] },
);

const output = execFileSync(
  process.execPath,
  [
    autolinkingCli,
    "react-native-config",
    "--json",
    "--platform",
    "ios",
    "--project-root",
    mobileRoot,
  ],
  {
    cwd: mobileRoot,
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
    encoding: "utf8",
  },
);

const config = JSON.parse(output);
config.project.ios.sourceDir = iosRoot;
process.stdout.write(JSON.stringify(config));
