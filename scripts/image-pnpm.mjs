/**
 * The image builds with pnpm from the registry's archive of one version,
 * added with its checksum (docker/Dockerfile). That version is the one the
 * repository declares for everyone else, `packageManager` in package.json:
 * the image is not built with another pnpm than the one the lockfile was
 * written and tested by.
 */
const ARCHIVE =
  /^ADD\s+--checksum=sha256:[0-9a-f]{64}\s+(?:\\\s+)?https:\/\/registry\.npmjs\.org\/pnpm\/-\/pnpm-(\d+\.\d+\.\d+)\.tgz\s/gm;
const DECLARED = /^pnpm@(\d+\.\d+\.\d+)$/;

/** What is wrong between the image's pnpm and the manifest's, one line each. */
export function imagePnpmProblems(dockerfile, manifest) {
  const declared = DECLARED.exec(String(manifest.packageManager ?? ""))?.[1];
  if (declared === undefined) {
    return ['package.json: "packageManager" is not pnpm@MAJOR.MINOR.PATCH'];
  }
  const archives = [...dockerfile.matchAll(ARCHIVE)];
  if (archives.length !== 1) {
    return [
      "docker/Dockerfile: pnpm's archive is added once, with its checksum (ADD --checksum=sha256:… https://registry.npmjs.org/pnpm/-/pnpm-<version>.tgz)",
    ];
  }
  const version = archives[0][1];
  return version === declared
    ? []
    : [
        `docker/Dockerfile: the image builds with pnpm ${version}, package.json declares ${declared}`,
      ];
}
