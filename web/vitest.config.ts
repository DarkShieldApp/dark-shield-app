import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: [
      'tests/integration/assessments-e2e.test.ts',
      'tests/integration/prompt-comparison.test.ts',
    ],
    setupFiles: ['tests/setup.ts'],
    passWithNoTests: false,
    clearMocks: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov', 'json-summary'],
      include: [
        'src/lib/**/*.ts',
        'src/server/**/*.ts',
        'scripts/lib/**/*.ts',
        'src/app/**/*.{ts,tsx}',
        'src/components/**/*.tsx',
      ],
      // Páginas declarativas, el layout común y el símbolo SVG carecen de lógica propia.
      exclude: [
        '**/*.d.ts',
        'src/app/layout.tsx',
        'src/app/page.tsx',
        'src/app/{login,profile,reports}/page.tsx',
        'src/app/reports/new/page.tsx',
        'src/components/Mark.tsx',
        'src/server/profiles.ts',
        // Estas rutas solo reexportan handlers medidos en src/server.
        'src/app/api/{admin/users,admin/roles/permissions,me/permissions}/route.ts',
        'src/app/api/admin/users/[[]id]/role/route.ts',
        'src/app/api/reports/[[]reportId]/assessments/route.ts',
      ],
      thresholds: {
        perFile: true,
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
});
