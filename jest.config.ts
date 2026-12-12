import type { Config } from "jest";

const shared = {
  testEnvironment: "node",
  roots: ["<rootDir>/__tests__"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.jest.json" }],
  },
} satisfies Config;

const config: Config = {
  reporters: ["default"],
  modulePathIgnorePatterns: ["<rootDir>/.next/", "<rootDir>/.core/", "<rootDir>/dist/"],
  collectCoverageFrom: ["src/**/*.ts", "prisma/seed.ts"],
  coverageThreshold: {
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
  },
  projects: [
    {
      ...shared,
      displayName: "unit",
      testMatch: ["<rootDir>/__tests__/**/*.test.ts"],
      testPathIgnorePatterns: ["\\.int\\.test\\.ts$"],
    },
    {
      ...shared,
      displayName: "integration",
      testMatch: ["<rootDir>/__tests__/**/*.int.test.ts"],
      globalSetup: "<rootDir>/__tests__/setup/integration-global-setup.ts",
    },
  ],
};

export default config;
