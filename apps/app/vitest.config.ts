import react from '@vitejs/plugin-react';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [react()],
  test: { name: 'app', include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom' },
});
