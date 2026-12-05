import next from "eslint-config-next";

// Next 16 ships a flat config; `next lint` is gone, so ESLint runs directly.
export default [
  ...next,
  {
    ignores: [".next/**", "node_modules/**", "apps/**/.next/**", "apps/**/node_modules/**", "supabase/functions/**", "presentation/**"],
  },
  {
    // Next 16 turns the React Compiler hook rules on as errors. This app loads
    // its data with fetch inside effects and setState, which those rules flag on
    // almost every page. They stay visible as warnings instead of blocking CI;
    // fixing them means moving the whole app to a data library, which is a
    // separate decision.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/immutability": "warn",
    },
  },
  {
    files: ["eslint.config.mjs"],
    rules: { "import/no-anonymous-default-export": "off" },
  },
];
