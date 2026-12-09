import semver from 'semver/preload'
import {
  RN_DIFF_REPOSITORIES,
  DEFAULT_APP_NAME,
  DEFAULT_APP_PACKAGE,
  PACKAGE_NAMES,
  RN_CHANGELOG_URLS,
} from './constants'
import versions from './releases'
import type { File } from 'gitdiff-parser'

const getRNDiffRepository = ({ packageName }: { packageName: string }) =>
  RN_DIFF_REPOSITORIES[packageName]

export const getReleasesFileURL = ({ packageName }: { packageName: string }) =>
  `https://raw.githubusercontent.com/${getRNDiffRepository({
    packageName,
  })}/master/${packageName === PACKAGE_NAMES.RNM ? 'RELEASES_MAC' : 'RELEASES'}`

export const getDiffURL = ({
  packageName,
  language,
  fromVersion,
  toVersion,
}: {
  packageName: string
  language: string
  fromVersion: string
  toVersion: string
}) => {
  const languageDir =
    packageName === PACKAGE_NAMES.RNM
      ? 'mac/'
      : packageName === PACKAGE_NAMES.RNW
      ? `${language}/`
      : ''

  return `https://raw.githubusercontent.com/${getRNDiffRepository({
    packageName,
  })}/diffs/diffs/${languageDir}${fromVersion}..${toVersion}.diff`
}

const getBranch = ({
  packageName,
  language,
  version,
}: {
  packageName: string
  language?: string
  version: string
}) =>
  packageName === PACKAGE_NAMES.RNM
    ? `mac/${version}`
    : packageName === PACKAGE_NAMES.RNW
    ? `${language}/${version}`
    : version

interface GetBinaryFileURLProps {
  packageName: string
  language?: string
  version: string
  path: string
}
// `path` must contain `RnDiffApp` prefix
export const getBinaryFileURL = ({
  packageName,
  language,
  version,
  path,
}: GetBinaryFileURLProps) => {
  const branch = getBranch({ packageName, language, version })

  return `https://raw.githubusercontent.com/${getRNDiffRepository({
    packageName,
  })}/release/${branch}/${path}`
}

export const removeAppPathPrefix = (path: string, appName = DEFAULT_APP_NAME) =>
  path.replace(new RegExp(`${appName}/`), '')

/**
 * Replaces DEFAULT_APP_PACKAGE and DEFAULT_APP_NAME in str with custom
 * values if provided.
 * str could be a path, or content from a text file.
 */
export const replaceAppDetails = (
  str: string,
  appName?: string,
  appPackage?: string
) => {
  const appNameOrFallback = appName || DEFAULT_APP_NAME
  const appPackageOrFallback =
    appPackage || `com.${appNameOrFallback.toLowerCase()}`

  return str
    .replaceAll(DEFAULT_APP_PACKAGE, appPackageOrFallback)
    .replaceAll(
      DEFAULT_APP_PACKAGE.replaceAll('.', '/'),
      appPackageOrFallback.replaceAll('.', '/')
    )
    .replaceAll(DEFAULT_APP_NAME, appNameOrFallback)
    .replaceAll(DEFAULT_APP_NAME.toLowerCase(), appNameOrFallback.toLowerCase())
}

export const getVersionsContentInDiff = ({
  packageName,
  fromVersion,
  toVersion,
}: {
  packageName: string
  fromVersion: string
  toVersion: string
}) => {
  if (!versions[packageName]) {
    return []
  }

  const cleanedToVersion = semver.valid(semver.coerce(toVersion))
  if (!cleanedToVersion) {
    return []
  }

  return versions[packageName].filter(({ version }) => {
    const cleanedVersion = semver.coerce(version)
    if (!cleanedVersion) {
      return false
    }

    // `cleanedVersion` can't be newer than `cleanedToVersion` nor older (or equal) than `fromVersion`
    return (
      semver.compare(cleanedToVersion, cleanedVersion) !== -1 &&
      ![0, -1].includes(semver.compare(cleanedVersion, fromVersion))
    )
  })
}

export const getChangelogURL = ({
  version,
  packageName,
}: {
  version: string
  packageName: string
}) => {
  if (packageName === PACKAGE_NAMES.RNW || packageName === PACKAGE_NAMES.RNM) {
    return `${RN_CHANGELOG_URLS[packageName]}v${version}`
  }

  return `${RN_CHANGELOG_URLS[packageName]}#v${version.replaceAll('.', '')}`
}

// If the browser is headless (running puppeteer) then it doesn't have any duration
export const getTransitionDuration = (duration: number) =>
  navigator.webdriver ? 0 : duration

/**
 * Stable ordering for the parsed diff files. `package.json` always stays on
 * top; every other file keeps the order it had in the raw diff. Returning an
 * explicit `0` keeps the result identical across refreshes instead of relying
 * on an engine-specific tie break, which previously made the first item (and
 * therefore anchor links) drift between loads.
 */
export const sortDiffFiles = (parsedDiff: File[]): File[] =>
  [...parsedDiff].sort(({ newPath: firstPath }, { newPath: secondPath }) => {
    const isFirstPackageJson = firstPath.includes('package.json')
    const isSecondPackageJson = secondPath.includes('package.json')

    if (isFirstPackageJson === isSecondPackageJson) {
      return 0
    }

    return isFirstPackageJson ? -1 : 1
  })

/**
 * The 0.61 -> 0.62 upgrade hides `gradlew.bat` because only its line endings
 * changed and the whole file rendered as a diff. The same predicate drives
 * both rendering and the completed-files counter, so a hidden file can no
 * longer stay in the total while being impossible to mark as done.
 */
export const isHiddenDiffFile = ({
  diffFile,
  fromVersion,
  toVersion,
}: {
  diffFile: File
  fromVersion: string
  toVersion: string
}) => {
  const isUpgradingFrom61 = semver.satisfies(fromVersion, '>= 0.61.0 <= 0.62.0')
  const isUpgradingTo62 = semver.satisfies(toVersion, '>= 0.62.0 <= 0.63.0')

  return (
    isUpgradingFrom61 &&
    isUpgradingTo62 &&
    !!diffFile.oldPath.match(/gradlew.bat/) &&
    !!diffFile.newPath.match(/gradlew.bat/)
  )
}

/**
 * Builds a unique key per diff file. Blob revisions alone collide when two
 * files share the same before/after blobs (for example newly added files with
 * identical contents), which previously made completing one file complete the
 * other one as well. Prefixing the file paths keeps every entry independent
 * while still distinguishing revisions of the same path.
 */
export const getDiffKey = (diffFile: File) =>
  `${diffFile.oldPath}->${diffFile.newPath}:${diffFile.oldRevision}..${diffFile.newRevision}`

/**
 * Anchor ids are derived from file paths, never from the completion key, so
 * share links keep landing on the same file even though the completion key
 * changed. Kept in sync with `DiffHeader.generatePathId`.
 */
export const getDiffAnchorId = ({
  oldPath,
  newPath,
}: {
  oldPath: string
  newPath: string
}) => {
  const isMoved = oldPath !== newPath
  const resolvedNewPath = newPath === '/dev/null' ? 'deleted' : newPath
  const path = isMoved ? oldPath + '-' + resolvedNewPath : oldPath
  return encodeURIComponent(path.replace(/[/\\]/g, '-'))
}

// settings constants
export const SHOW_LATEST_RCS = 'Show latest release candidates'

/**
 * Returns the file paths to display for each side of the diff. Takes into account
 * custom app name and package, and truncates the leading app name to provide
 * paths relative to the project directory.
 */
export const getFilePathsToShow = ({
  oldPath,
  newPath,
  appName,
  appPackage,
}: {
  oldPath: string
  newPath: string
  appName?: string
  appPackage?: string
}) => {
  const oldPathSanitized = replaceAppDetails(oldPath, appName, appPackage)
  const newPathSanitized = replaceAppDetails(newPath, appName, appPackage)

  return {
    oldPath: removeAppPathPrefix(oldPathSanitized, appName),
    newPath: removeAppPathPrefix(newPathSanitized, appName),
  }
}
