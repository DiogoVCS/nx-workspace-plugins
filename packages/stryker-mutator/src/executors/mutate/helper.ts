export interface StrykerConfig {
  jest?: {
    configFile?: string;
  };
  [key: string]: unknown;
}

/**
 * Loads a Stryker config file.
 *
 * Kept in its own module so the executor's tests can mock it.
 */
export const loadStrykerConfig = async (
  strykerConfigPath: string
): Promise<StrykerConfig> => {
  return await import(strykerConfigPath);
};
