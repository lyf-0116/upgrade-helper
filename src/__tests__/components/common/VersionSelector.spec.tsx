import React from 'react'
import { render, waitFor } from '@testing-library/react'
import VersionSelector from '../../../components/common/VersionSelector'
import { PACKAGE_NAMES } from '../../../constants'

// query-string@8 ships ESM only and the ts-jest setup does not transform it.
// The selector only needs the parsed search params, so mirror them from jsdom.
jest.mock('query-string', () => ({
  parse: (search: string) =>
    Object.fromEntries(new URLSearchParams(search.replace(/^\?/, ''))),
}))

// Mirrors the rn-diff-purge RELEASES shape: one semver line per release,
// newest first, stable releases before their release candidates.
const MOCK_RELEASES = [
  '0.66.1',
  '0.66.0',
  '0.66.0-rc.1',
  '0.65.1',
  '0.65.0',
  '0.64.2',
  '0.64.1',
  '0.64.0',
  '0.64.0-rc.1',
  '0.63.4',
  '0.63.3',
].join('\n')

const renderSelector = () => {
  const showDiff = jest.fn()

  const utils = render(
    <VersionSelector
      packageName={PACKAGE_NAMES.RN}
      language="cpp"
      isPackageNameDefinedInURL={false}
      showDiff={showDiff}
      showReleaseCandidates={false}
      appPackage=""
    />
  )

  return { showDiff, ...utils }
}

const getSelectorValues = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.ant-select-selection-item')).map(
    (node) => node.textContent
  )

describe('VersionSelector shared-link handling', () => {
  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        text: () => Promise.resolve(MOCK_RELEASES),
      })
    ) as typeof fetch
    window.history.pushState({}, '', '/')
  })

  it('restores valid from/to versions from the URL and triggers the diff', async () => {
    window.history.pushState({}, '', '/?from=0.64.2&to=0.66.1')

    const { container, showDiff } = renderSelector()

    await waitFor(() =>
      expect(showDiff).toHaveBeenCalledWith({
        fromVersion: '0.64.2',
        toVersion: '0.66.1',
      })
    )

    expect(getSelectorValues(container)).toEqual(['0.64.2', '0.66.1'])
  })

  it('canonicalizes lenient URL versions onto the raw RELEASES lines', async () => {
    window.history.pushState({}, '', '/?from=v0.64.2&to=v0.66.1')

    const { showDiff } = renderSelector()

    await waitFor(() =>
      expect(showDiff).toHaveBeenCalledWith({
        fromVersion: '0.64.2',
        toVersion: '0.66.1',
      })
    )
  })

  it('falls back to the latest release when the URL target is invalid', async () => {
    window.history.pushState({}, '', '/?from=0.64.2&to=9.9.9')

    const { container, showDiff } = renderSelector()

    await waitFor(() => {
      const [, toValue] = getSelectorValues(container)
      expect(toValue).toBe('0.66.1')
    })

    expect(showDiff).not.toHaveBeenCalled()
  })

  it('never keeps the target version inside the from-version list', async () => {
    window.history.pushState({}, '', '/?from=0.63.3&to=0.66.1')

    const { container, showDiff } = renderSelector()

    await waitFor(() =>
      expect(showDiff).toHaveBeenCalledWith({
        fromVersion: '0.63.3',
        toVersion: '0.66.1',
      })
    )

    // The from selector keeps only strictly older releases.
    const fromSelect = container.querySelector(
      '[data-testid="fromVersionSelector"]'
    )
    const fromTitle = fromSelect?.querySelector(
      '.ant-select-selection-item'
    )?.textContent
    expect(fromTitle).toBe('0.63.3')
  })
})
