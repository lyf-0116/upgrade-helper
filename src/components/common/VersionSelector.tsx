import React, { Fragment, useState, useEffect, useRef } from 'react'
import styled from '@emotion/styled'
import { Popover } from 'antd'
import semver from 'semver/preload'
import queryString from 'query-string'
import { Select } from '.'
import UpgradeButton from './UpgradeButton'
import { useFetchReleaseVersions } from '../../hooks/fetch-release-versions'
import { updateURL } from '../../utils/update-url'
import { deviceSizes } from '../../utils/device-sizes'
import {
  buildReleaseIndex,
  filterReleasedVersions,
  getFirstMajorRelease,
  validateReleasedVersion,
  type ReleaseIndex,
} from '../../utils/version'
import type { SelectProps } from './Select'

export const testIDs = {
  fromVersionSelector: 'fromVersionSelector',
  toVersionSelector: 'toVersionSelector',
}

const Selectors = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;

  @media ${deviceSizes.tablet} {
    flex-direction: row;
  }
`

const FromVersionSelector = styled(Select)``

interface ToVersionSelectorProps extends SelectProps {
  popover?: React.ReactNode
}

const ToVersionSelector = styled(
  ({ popover, ...props }: ToVersionSelectorProps) =>
    popover ? (
      // @ts-ignore-next-line
      React.cloneElement(popover, {
        children: <Select {...props} />,
      })
    ) : (
      <Select {...props} />
    )
)``

const getVersionsInURL = (): {
  fromVersion: string
  toVersion: string
} => {
  // Parses `/?from=VERSION&to=VERSION` from URL
  const { from: fromVersion, to: toVersion } = queryString.parse(
    window.location.search
  )

  return {
    fromVersion: fromVersion as string,
    toVersion: toVersion as string,
  }
}

// Users making changes to version should not retain anchor links
// to files that may or may not change.
const stripAnchorInUrl = () => {
  if (window.location.hash) {
    const url = new URL(window.location.toString())
    url.hash = ''
    window.history.pushState({}, '', url)
  }
  return true
}

const compareReleaseCandidateVersions = ({
  version,
  versionToCompare,
}: {
  version: string | semver.SemVer
  versionToCompare: string | semver.SemVer
}) =>
  ['prerelease', 'prepatch', null].includes(
    semver.diff(version, versionToCompare)
  )

// Check if `from` rc version is one of the latest major release (ie. 0.60.0)
const checkIfVersionIsALatestRC = ({
  version,
  latestVersion,
}: {
  version: string
  latestVersion: string
}) =>
  semver.prerelease(version) &&
  compareReleaseCandidateVersions({
    version: latestVersion,
    versionToCompare: version,
  })

// Filters out release candidates from `releasedVersion` with the
// exception of the release candidates from the latest version
const getReleasedVersionsWithCandidates = ({
  versionIndex,
  toVersion,
  latestVersion,
  showReleaseCandidates,
}: {
  versionIndex: ReleaseIndex
  toVersion: string
  latestVersion: string
  showReleaseCandidates: boolean
}) => {
  const isToVersionAReleaseCandidate = semver.prerelease(toVersion) !== null
  const isLatestAReleaseCandidate = semver.prerelease(latestVersion) !== null

  return versionIndex.releases.filter((releasedVersion) => {
    // Show the release candidates of the latest version
    const isLatestReleaseCandidate =
      showReleaseCandidates &&
      checkIfVersionIsALatestRC({
        version: releasedVersion,
        latestVersion,
      })

    return (
      isLatestReleaseCandidate ||
      semver.prerelease(releasedVersion) === null ||
      (isToVersionAReleaseCandidate &&
        compareReleaseCandidateVersions({
          version: toVersion,
          versionToCompare: releasedVersion,
        })) ||
      (isLatestAReleaseCandidate &&
        compareReleaseCandidateVersions({
          version: latestVersion,
          versionToCompare: releasedVersion,
        }))
    )
  })
}

const VersionSelector = ({
  packageName,
  language,
  isPackageNameDefinedInURL,
  showDiff,
  showReleaseCandidates,
  appPackage,
  appName,
}: {
  packageName: string
  language: string
  isPackageNameDefinedInURL: boolean
  showDiff: (args: { fromVersion: string; toVersion: string }) => void
  showReleaseCandidates: boolean
  appPackage: string
  appName?: string
}) => {
  const { isLoading, isDone, releaseVersions } = useFetchReleaseVersions({
    packageName,
  })
  const [allVersions, setAllVersions] = useState<string[]>([])
  const [fromVersionList, setFromVersionList] = useState<string[]>([])
  const [toVersionList, setToVersionList] = useState<string[]>([])
  const [hasVersionsFromURL, setHasVersionsFromURL] = useState<boolean>(false)

  const [localFromVersion, setLocalFromVersion] = useState<string>('')
  const [localToVersion, setLocalToVersion] = useState<string>('')

  const upgradeButtonEl = useRef<HTMLElement>(null)

  useEffect(() => {
    const versionsInURL = getVersionsInURL()

    const fetchVersions = () => {
      const versionIndex = buildReleaseIndex(releaseVersions)

      // An empty RELEASES response (fetch failure / upstream issue) must not
      // crash the selectors: keep them empty instead of throwing on undefined.
      if (versionIndex.releases.length === 0) {
        setAllVersions([])
        setFromVersionList([])
        setToVersionList([])
        setLocalFromVersion('')
        setLocalToVersion('')
        setHasVersionsFromURL(false)
        return
      }

      // Check if the versions provided in the URL are valid
      const fromVersionFromURL = validateReleasedVersion({
        versionIndex,
        version: versionsInURL.fromVersion,
      })

      const toVersionFromURL = validateReleasedVersion({
        versionIndex,
        version: versionsInURL.toVersion,
        minVersion: versionsInURL.fromVersion,
      })

      const hasFromVersionInURL = fromVersionFromURL !== null
      const hasToVersionInURL = toVersionFromURL !== null

      const latestVersion = versionIndex.releases[0]
      // If the version from URL is not valid then fallback to the latest
      const toVersionToBeSet = hasToVersionInURL
        ? toVersionFromURL
        : latestVersion

      // Remove `rc` versions from the array of versions
      const sanitizedVersions = getReleasedVersionsWithCandidates({
        versionIndex,
        toVersion: toVersionToBeSet,
        latestVersion,
        showReleaseCandidates,
      })

      const sanitizedVersionIndex = buildReleaseIndex(sanitizedVersions)
      setAllVersions(sanitizedVersions)

      const fromVersionToBeSet = hasFromVersionInURL
        ? fromVersionFromURL
        : // Get first major release before latest
          getFirstMajorRelease({
            versionIndex: sanitizedVersionIndex,
            versionToCompare: toVersionToBeSet,
          }) || sanitizedVersions[sanitizedVersions.length - 1] // Fallback to last version if no major release found

      setFromVersionList(
        filterReleasedVersions({
          versionIndex: sanitizedVersionIndex,
          maxVersion: toVersionToBeSet,
        })
      )
      setToVersionList(
        filterReleasedVersions({
          versionIndex: sanitizedVersionIndex,
          minVersion: fromVersionToBeSet,
        })
      )

      setLocalFromVersion(fromVersionToBeSet)
      setLocalToVersion(toVersionToBeSet)

      const doesHaveVersionsInURL = hasFromVersionInURL && hasToVersionInURL

      setHasVersionsFromURL(!!doesHaveVersionsInURL)
    }

    if (isDone) {
      fetchVersions()
    }
  }, [
    isDone,
    releaseVersions,
    setLocalFromVersion,
    setLocalToVersion,
    showReleaseCandidates,
  ])

  useEffect(() => {
    if (isLoading) {
      return
    }

    const allVersionsIndex = buildReleaseIndex(allVersions)
    setFromVersionList(
      filterReleasedVersions({
        versionIndex: allVersionsIndex,
        maxVersion: localToVersion,
      })
    )
    setToVersionList(
      filterReleasedVersions({
        versionIndex: allVersionsIndex,
        minVersion: localFromVersion,
      })
    )

    if (hasVersionsFromURL) {
      upgradeButtonEl?.current?.click()
    }
  }, [
    isLoading,
    allVersions,
    localFromVersion,
    localToVersion,
    hasVersionsFromURL,
    showReleaseCandidates,
  ])

  const onShowDiff = () => {
    showDiff({
      fromVersion: localFromVersion,
      toVersion: localToVersion,
    })

    updateURL({
      packageName,
      language,
      isPackageNameDefinedInURL,
      fromVersion: localFromVersion,
      toVersion: localToVersion,
      appPackage,
      appName,
    })
  }

  return (
    <Fragment>
      <Selectors>
        <FromVersionSelector
          showSearch
          data-testid={testIDs.fromVersionSelector}
          title={`What's your current ${packageName} version?`}
          loading={isLoading}
          value={localFromVersion}
          options={fromVersionList}
          onChange={(chosenVersion) =>
            stripAnchorInUrl() && setLocalFromVersion(chosenVersion)
          }
        />

        <ToVersionSelector
          showSearch
          data-testid={testIDs.toVersionSelector}
          title="To which version would you like to upgrade?"
          loading={isLoading}
          value={localToVersion}
          options={toVersionList}
          popover={
            localToVersion === '0.60.1' && (
              <Popover
                open={true}
                placement="topLeft"
                content="We recommend using the latest 0.60 patch release instead of 0.60.1."
              />
            )
          }
          onChange={(chosenVersion) =>
            stripAnchorInUrl() && setLocalToVersion(chosenVersion)
          }
        />
      </Selectors>

      <UpgradeButton ref={upgradeButtonEl} onShowDiff={onShowDiff} />
    </Fragment>
  )
}

export default VersionSelector
