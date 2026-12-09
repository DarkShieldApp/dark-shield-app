import { defineConfig } from 'vitest/config';

/** Práctica 11: compara los prompts V1 y V2 contra DeepSeek real. Necesita DEEPSEEK_API_KEY. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/prompt-comparison.test.ts'],
    testTimeout: 120_000,
    fileParallelism: false,
  },
});
