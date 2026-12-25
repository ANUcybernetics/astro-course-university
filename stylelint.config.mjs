export default {
  extends: ["stylelint-config-standard"],
  ignoreFiles: ["dist/**", ".astro/**", "node_modules/**"],
  rules: {
    "no-descending-specificity": null,
    "comment-empty-line-before": null,
    "custom-property-empty-line-before": null,
    "value-keyword-case": null,
    "import-notation": null,
    "selector-class-pattern": null,
    "custom-property-pattern": null,
    // --- repo-specific deltas below ---
  },
  overrides: [
    // Scoped <style> blocks in components, via postcss-html. :global() is not a
    // pseudo-class stylelint knows, and oxfmt owns the blank lines here.
    {
      files: ["**/*.astro"],
      customSyntax: "postcss-html",
      rules: {
        "selector-pseudo-class-no-unknown": [true, { ignorePseudoClasses: ["global"] }],
        "rule-empty-line-before": null,
        "at-rule-empty-line-before": null,
      },
    },
  ],
};
