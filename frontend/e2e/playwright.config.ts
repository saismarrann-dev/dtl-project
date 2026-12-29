import { defineConfig } from '@playwright/test';
export default defineConfig({use:{baseURL:process.env.EPISTEME_TEST_URL??'http://127.0.0.1:8000'},
  testDir:'.',testMatch:'*.spec.ts'});
