/** The release version: set by the Docker build (APP_VERSION), else the package version when run from source. */
export const VERSION = process.env.APP_VERSION || process.env.npm_package_version || "0.1.0";
