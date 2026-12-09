import React from 'react'
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from '@testing-library/react'
import { ThemeProvider } from '@emotion/react'
import DiffViewer from '../../../components/common/DiffViewer'
import { lightTheme } from '../../../theme'
import type { File } from 'gitdiff-parser'

const buildFile = (overrides: Partial<File>): File =>
  ({
    hunks: [
      {
        content: '@@ -1 +1 @@',
        oldStart: 1,
        newStart: 1,
        oldLines: 1,
        newLines: 1,
        changes: [
          { type: 'delete', content: '-old', lineNumber: 1, isDelete: true },
          { type: 'insert', content: '+new', lineNumber: 1, isInsert: true },
        ],
      },
    ],
    oldEndingNewLine: true,
    newEndingNewLine: true,
    oldMode: '100644',
    newMode: '100644',
    oldRevision: 'old-revision',
    newRevision: 'new-revision',
    oldPath: 'RnDiffApp/old.txt',
    newPath: 'RnDiffApp/new.txt',
    type: 'modify',
    ...overrides,
  } as File)

const collidingFiles: File[] = [
  buildFile({
    oldPath: 'RnDiffApp/alpha/config.json',
    newPath: 'RnDiffApp/alpha/config.json',
    oldRevision: '000000000',
    newRevision: 'shared-blob',
  }),
  buildFile({
    oldPath: 'RnDiffApp/beta/config.json',
    newPath: 'RnDiffApp/beta/config.json',
    oldRevision: '000000000',
    newRevision: 'shared-blob',
  }),
]

const hiddenGradlewFiles: File[] = [
  buildFile({
    oldPath: 'RnDiffApp/android/gradlew.bat',
    newPath: 'RnDiffApp/android/gradlew.bat',
  }),
  buildFile({
    oldPath: 'RnDiffApp/package.json',
    newPath: 'RnDiffApp/package.json',
  }),
]

const mockUseFetchDiff = jest.fn()

jest.mock('../../../hooks/fetch-diff', () => ({
  useFetchDiff: () => mockUseFetchDiff(),
}))

const baseProps = {
  shouldShowDiff: true,
  packageName: 'react-native',
  language: 'cpp',
  fromVersion: '0.70.0',
  toVersion: '0.71.0',
  appName: '',
  appPackage: '',
}

const viewerWithProps = (props: Partial<typeof baseProps> = {}) => (
  <ThemeProvider theme={lightTheme}>
    <DiffViewer {...baseProps} {...props} />
  </ThemeProvider>
)

const renderViewer = (props: Partial<typeof baseProps> = {}) =>
  render(viewerWithProps(props))

// The fixed counter renders "<span class=completedAmount>n</span> /total".
const getCounterText = () =>
  document.querySelector('.completedAmount')?.textContent

const getCounterTotal = () => {
  const popover = document.querySelector('.completedAmount')?.parentElement
  return popover?.textContent?.replace(/\s/g, '')
}

// Resolve each "Mark as viewed" trigger button from the active diff section.
const getCompleteButtonsInSection = (sectionIndex: number) => {
  const sections = screen.getAllByTestId('diffSection')
  return within(sections[sectionIndex])
    .getAllByRole('button')
    .filter((button) =>
      button.querySelector('[aria-label="check"], [aria-label="rollback"]')
    )
}

describe('DiffViewer completion behavior', () => {
  afterEach(() => {
    mockUseFetchDiff.mockReset()
  })

  it('keeps completion state independent when blob revisions collide', () => {
    mockUseFetchDiff.mockReturnValue({
      isLoading: false,
      diff: collidingFiles,
    })

    renderViewer()

    expect(getCounterText()).toBe('1')
    expect(getCounterTotal()).toBe('1/2')

    const [firstCompleteButton] = getCompleteButtonsInSection(0)

    fireEvent.click(firstCompleteButton)

    expect(getCounterText()).toBe('1')
    expect(getCounterTotal()).toBe('1/2')

    // The first file moves to the Done section (rollback), while the second
    // file stays in the active section still showing "check". This proves the
    // two entries never share completion even with identical blob revisions.
    const [doneButton] = getCompleteButtonsInSection(1)
    expect(doneButton.querySelector('[aria-label="rollback"]')).toBeTruthy()

    const [stillActiveButton] = getCompleteButtonsInSection(0)
    expect(stillActiveButton.querySelector('[aria-label="check"]')).toBeTruthy()

    fireEvent.click(stillActiveButton)
    expect(getCounterText()).toBe('2')
    expect(screen.getByText('Your upgrade is done 🎉🎉')).toBeTruthy()
  })

  it('counts only clickable files when a version rule hides a file', () => {
    mockUseFetchDiff.mockReturnValue({
      isLoading: false,
      diff: hiddenGradlewFiles,
    })

    renderViewer({ fromVersion: '0.61.5', toVersion: '0.62.2' })

    // gradlew.bat is hidden, so only package.json participates in the total.
    expect(getCounterTotal()).toBe('1/1')
    expect(screen.queryByText(/gradlew\.bat/)).toBeNull()

    const [completeButton] = getCompleteButtonsInSection(0)
    fireEvent.click(completeButton)

    expect(getCounterText()).toBe('1')
    expect(screen.getByText('Your upgrade is done 🎉🎉')).toBeTruthy()
  })

  it('restarts progress from zero after switching the version pair', () => {
    mockUseFetchDiff.mockReturnValue({
      isLoading: false,
      diff: collidingFiles,
    })

    const { rerender } = renderViewer()

    fireEvent.click(getCompleteButtonsInSection(0)[0])
    expect(getCounterText()).toBe('1')

    mockUseFetchDiff.mockReturnValue({
      isLoading: true,
      diff: [],
    })

    rerender(viewerWithProps({ fromVersion: '0.71.0', toVersion: '0.72.0' }))

    // While the next diff loads, the counter is not rendered and no stale
    // completion survives.
    expect(document.querySelector('.completedAmount')).toBeNull()

    mockUseFetchDiff.mockReturnValue({
      isLoading: false,
      diff: collidingFiles,
    })

    rerender(viewerWithProps({ fromVersion: '0.71.0', toVersion: '0.72.0' }))

    expect(getCounterText()).toBe('1')
    expect(getCounterTotal()).toBe('1/2')
    expect(screen.queryByText('Your upgrade is done 🎉🎉')).toBeNull()
  })

  it('keeps anchor links tied to stable file-path ids', async () => {
    mockUseFetchDiff.mockReturnValue({
      isLoading: false,
      diff: collidingFiles,
    })

    renderViewer()

    await waitFor(() => {
      // The anchor-copy button points at the path-derived header id, which is
      // independent of the completion key and stays stable for share links.
      expect(screen.getAllByLabelText('link').length).toBe(2)
      expect(
        document.getElementById('RnDiffApp-alpha-config.json')
      ).toBeTruthy()
      expect(document.getElementById('RnDiffApp-beta-config.json')).toBeTruthy()
    })
  })
})
