import semver from 'semver/preload'

/**
 * Single identity used for every version comparison (validation, filtering,
 * range checks). It is the full semver value of a release, so release
 * candidates keep their prerelease identity instead of being coerced into the
 * stable release. `semver.coerce` is only used as a lenient fallback for
 * strings that are not valid semver (e.g. with a leading `v`).
 *
 * This key must never be used to build diff URLs: diff files are named with
 * the raw version published in the RELEASES file, so keep both around.
 */
export const getVersionKey = (version: string): string | null => {
  const parsed = semver.parse(version)
  if (parsed) {
    return parsed.version
  }

  const coerced = semver.coerce(version)
  return coerced ? coerced.version : null
}

const compareKeys = (keyA: string, keyB: string): number =>
  semver.compare(keyA, keyB)

export interface ReleaseIndex {
  /** Every released version, kept in the raw RELEASES order. */
  releases: string[]
  /** Maps a comparison key to the raw version line from RELEASES. */
  byKey: Map<string, string>
}

/**
 * Builds an index from the raw lines of a RELEASES file. The first line of a
 * given key wins, which relies on RELEASES being ordered by release date with
 * stable releases published before their release candidates. No sorting is
 * applied here: release ordering is owned by the upstream RELEASES file.
 */
export const buildReleaseIndex = (releases: string[]): ReleaseIndex => {
  const byKey = new Map<string, string>()

  releases.forEach((release) => {
    const key = getVersionKey(release)
    if (key && !byKey.has(key)) {
      byKey.set(key, release)
    }
  })

  return { releases, byKey }
}

/**
 * Returns the raw RELEASES line for a version coming from the URL or from a
 * selector. Returns null when the version is not part of the released set.
 */
export const getReleaseVersion = (
  versionIndex: ReleaseIndex,
  version: string | null
): string | null => {
  if (!version) {
    return null
  }

  const key = getVersionKey(version)
  return key ? versionIndex.byKey.get(key) ?? null : null
}

/**
 * Filters released versions with the same comparison key used for validation.
 * Bounds are compared on full semver keys (prereleases included), while the
 * returned values stay raw so they can be displayed and used in diff URLs.
 */
export const filterReleasedVersions = ({
  versionIndex,
  minVersion,
  maxVersion,
}: {
  versionIndex: ReleaseIndex
  minVersion?: string | null
  maxVersion?: string | null
}): string[] => {
  const minKey = minVersion ? getVersionKey(minVersion) : null
  const maxKey = maxVersion ? getVersionKey(maxVersion) : null

  return versionIndex.releases.filter((release) => {
    const key = getVersionKey(release)
    if (!key) {
      return false
    }

    const isAboveMin = minKey ? compareKeys(key, minKey) > 0 : true
    const isBelowMax = maxKey ? compareKeys(key, maxKey) < 0 : true

    return isAboveMin && isBelowMax
  })
}

/**
 * Finds the first minor release (which in react-native is a major) older than
 * `versionToCompare`, walking the raw RELEASES order so release candidates
 * never take the spot of a stable release.
 */
export const getFirstMajorRelease = ({
  versionIndex,
  versionToCompare,
}: {
  versionIndex: ReleaseIndex
  versionToCompare: string
}): string | undefined => {
  const comparisonKey = getVersionKey(versionToCompare)
  if (!comparisonKey) {
    return undefined
  }

  return versionIndex.releases.find((release) => {
    const releaseKey = getVersionKey(release)

    return (
      releaseKey &&
      compareKeys(releaseKey, comparisonKey) < 0 &&
      semver.diff(releaseKey, comparisonKey) === 'minor'
    )
  })
}

/**
 * Validates a URL/selector version against the released set using the shared
 * key, optionally enforcing a strict lower bound (e.g. `from` for `to`).
 * Returns the canonical raw RELEASES line, or null when not valid.
 */
export const validateReleasedVersion = ({
  versionIndex,
  version,
  minVersion,
}: {
  versionIndex: ReleaseIndex
  version: string | null
  minVersion?: string | null
}): string | null => {
  const rawVersion = getReleaseVersion(versionIndex, version)
  if (!rawVersion) {
    return null
  }

  if (minVersion) {
    const versionKey = getVersionKey(rawVersion)
    const minKey = getVersionKey(minVersion)

    if (!versionKey || !minKey || compareKeys(versionKey, minKey) <= 0) {
      return null
    }
  }

  return rawVersion
}

/**
 * The completion celebration is only meaningful when a diff actually contains
 * files. An empty diff (failed request, 404, unparseable response) must not be
 * reported as a finished upgrade.
 */
export const isUpgradeComplete = ({
  diffLength,
  completedLength,
}: {
  diffLength: number
  completedLength: number
}): boolean => diffLength > 0 && diffLength === completedLength
