// Packaging config for Mozilla's web-ext tool (`npx web-ext lint` / `build`).
// Only the seven runtime files listed in main.md belong in the .xpi.
module.exports = {
  ignoreFiles: [
    "test.js",
    "tags.md",
    "main.md",
    "README.md",
    "license.md",
    "amo-submission.md",
    "web-ext-config.cjs",
  ],
};
