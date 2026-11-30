export function getMainEnv(key: string): string {
  const envValue = import.meta.env[key as keyof ImportMetaEnv];
  if (typeof envValue === "string" && envValue.trim()) {
    return envValue.trim();
  }

  const processValue = process.env[key];
  if (typeof processValue === "string" && processValue.trim()) {
    return processValue.trim();
  }

  return "";
}

/**
 * Returns true when running inside automated Vitest or Playwright test suites.
 */
export function isTestEnvironment(): boolean {
  return (
    process.env.NODE_ENV === "test" ||
    Boolean(process.env.PLAYWRIGHT_TEST) ||
    Boolean(process.env.TEST_USER_DATA_DIR) ||
    process.env.VITEST !== undefined
  );
}
