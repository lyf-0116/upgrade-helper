import {
  buildReleaseIndex,
  filterReleasedVersions,
  getFirstMajorRelease,
  getReleaseVersion,
  getVersionKey,
  isUpgradeComplete,
  validateReleasedVersion,
} from '../utils/version'

// Mirrors the rn-diff-purge RELEASES shape: one semver line per release,
// ordered by publish date, stable releases before their release candidates.
const RELEASES = [
  '0.64.2',
  '0.64.1',
  '0.64.0',
  '0.64.0-rc.3',
  '0.64.0-rc.2',
  '0.64.0-rc.1',
  '0.64.0-rc.0',
  '0.63.4',
  '0.63.3',
  '0.63.2',
  '0.63.1',
  '0.63.0',
  '0.62.2',
  '0.62.1',
]

const index = buildReleaseIndex(RELEASES)

describe('getVersionKey', () => {
  it('keeps the prerelease identity of release candidates', () => {
    expect(getVersionKey('0.59.0-rc.1')).toBe('0.59.0-rc.1')
    expect(getVersionKey('0.59.0')).toBe('0.59.0')
    expect(getVersionKey('0.59.0-rc.1')).not.toBe(getVersionKey('0.59.0'))
  })

  it('normalizes lenient but non-semver strings through coerce', () => {
    expect(getVersionKey('v0.64.2')).toBe('0.64.2')
    expect(getVersionKey('not-a-version')).toBeNull()
  })
})

describe('buildReleaseIndex / getReleaseVersion', () => {
  it('resolves a URL version to its raw RELEASES line via the shared key', () => {
    expect(getReleaseVersion(index, 'v0.64.2')).toBe('0.64.2')
    expect(getReleaseVersion(index, '0.64.0-rc.1')).toBe('0.64.0-rc.1')
  })

  it('does not collapse a release candidate onto the stable release', () => {
    expect(getReleaseVersion(index, '0.64.0-rc.3')).toBe('0.64.0-rc.3')
    expect(getReleaseVersion(index, '0.64.0')).toBe('0.64.0')
  })

  it('returns null for versions outside the released set', () => {
    expect(getReleaseVersion(index, '9.9.9')).toBeNull()
    expect(getReleaseVersion(index, null)).toBeNull()
  })

  it('preserves the raw RELEASES order instead of sorting', () => {
    expect(index.releases).toEqual(RELEASES)
  })
})

describe('validateReleasedVersion', () => {
  it('accepts a released version using the same key as filtering', () => {
    expect(
      validateReleasedVersion({
        versionIndex: index,
        version: 'v0.64.2',
      })
    ).toBe('0.64.2')
  })

  it('enforces the min bound on full semver keys', () => {
    expect(
      validateReleasedVersion({
        versionIndex: index,
        version: '0.63.3',
        minVersion: '0.63.2',
      })
    ).toBe('0.63.3')

    expect(
      validateReleasedVersion({
        versionIndex: index,
        version: '0.63.2',
        minVersion: '0.63.2',
      })
    ).toBeNull()
  })

  it('treats release candidates as strictly below their stable release', () => {
    expect(
      validateReleasedVersion({
        versionIndex: index,
        version: '0.64.0',
        minVersion: '0.64.0-rc.3',
      })
    ).toBe('0.64.0')

    expect(
      validateReleasedVersion({
        versionIndex: index,
        version: '0.64.0-rc.3',
        minVersion: '0.64.0',
      })
    ).toBeNull()
  })

  it('rejects versions absent from RELEASES even when semver-valid', () => {
    expect(
      validateReleasedVersion({ versionIndex: index, version: '9.9.9' })
    ).toBeNull()
  })
})

describe('filterReleasedVersions', () => {
  it('uses strict bounds so the target version stays out of the from list', () => {
    const fromList = filterReleasedVersions({
      versionIndex: index,
      maxVersion: '0.64.2',
    })

    expect(fromList).not.toContain('0.64.2')
    expect(fromList).toContain('0.64.1')
  })

  it('uses the same key as validation, keeping raw versions for diff URLs', () => {
    const toList = filterReleasedVersions({
      versionIndex: index,
      minVersion: 'v0.63.2',
    })

    expect(toList).toContain('0.63.3')
    expect(toList).not.toContain('0.63.2')
    expect(toList.every((version) => RELEASES.includes(version))).toBe(true)
  })

  it('orders release candidates after the stable release per RELEASES order', () => {
    const fromList = filterReleasedVersions({
      versionIndex: index,
      maxVersion: '0.64.2',
    })

    expect(fromList.indexOf('0.64.0')).toBeLessThan(
      fromList.indexOf('0.64.0-rc.0')
    )
  })
})

describe('getFirstMajorRelease', () => {
  it('picks the prior stable minor release, never a release candidate', () => {
    const withCandidates = buildReleaseIndex(RELEASES)

    expect(
      getFirstMajorRelease({
        versionIndex: withCandidates,
        versionToCompare: '0.64.2',
      })
    ).toBe('0.63.4')
  })

  it('returns undefined when there is no older minor release', () => {
    const oldestOnly = buildReleaseIndex(['0.62.1'])

    expect(
      getFirstMajorRelease({
        versionIndex: oldestOnly,
        versionToCompare: '0.62.1',
      })
    ).toBeUndefined()
  })
})

describe('isUpgradeComplete', () => {
  it('is false for an empty diff so failed loads never look "done"', () => {
    expect(isUpgradeComplete({ diffLength: 0, completedLength: 0 })).toBe(false)
  })

  it('is true only when every real diff file is completed', () => {
    expect(isUpgradeComplete({ diffLength: 3, completedLength: 3 })).toBe(true)
    expect(isUpgradeComplete({ diffLength: 3, completedLength: 2 })).toBe(false)
  })
})
