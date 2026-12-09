import {
  getDiffKey,
  getDiffAnchorId,
  isHiddenDiffFile,
  sortDiffFiles,
} from '../utils'
import type { File } from 'gitdiff-parser'

const buildFile = (overrides: Partial<File>): File =>
  ({
    hunks: [],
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

describe('getDiffKey', () => {
  it('stays unique when two files share the same before/after revisions', () => {
    const firstFile = buildFile({
      oldPath: 'RnDiffApp/a/config.json',
      newPath: 'RnDiffApp/a/config.json',
      oldRevision: '000000000',
      newRevision: 'abc123def',
    })
    const secondFile = buildFile({
      oldPath: 'RnDiffApp/b/config.json',
      newPath: 'RnDiffApp/b/config.json',
      oldRevision: '000000000',
      newRevision: 'abc123def',
    })

    expect(getDiffKey(firstFile)).not.toEqual(getDiffKey(secondFile))
  })

  it('distinguishes revisions of the same path', () => {
    const before = buildFile({
      oldPath: 'RnDiffApp/app.json',
      newPath: 'RnDiffApp/app.json',
      oldRevision: '111',
      newRevision: '222',
    })
    const after = buildFile({
      oldPath: 'RnDiffApp/app.json',
      newPath: 'RnDiffApp/app.json',
      oldRevision: '222',
      newRevision: '333',
    })

    expect(getDiffKey(before)).not.toEqual(getDiffKey(after))
  })
})

describe('isHiddenDiffFile', () => {
  const gradlewBat = buildFile({
    oldPath: 'RnDiffApp/android/gradlew.bat',
    newPath: 'RnDiffApp/android/gradlew.bat',
  })

  it('hides gradlew.bat only for the 0.61 -> 0.62 upgrade', () => {
    expect(
      isHiddenDiffFile({
        diffFile: gradlewBat,
        fromVersion: '0.61.5',
        toVersion: '0.62.2',
      })
    ).toBe(true)
  })

  it('keeps gradlew.bat visible for other version ranges', () => {
    expect(
      isHiddenDiffFile({
        diffFile: gradlewBat,
        fromVersion: '0.62.2',
        toVersion: '0.63.0',
      })
    ).toBe(false)
  })

  it('never hides unrelated files in the 0.61 -> 0.62 range', () => {
    const otherFile = buildFile({
      oldPath: 'RnDiffApp/package.json',
      newPath: 'RnDiffApp/package.json',
    })

    expect(
      isHiddenDiffFile({
        diffFile: otherFile,
        fromVersion: '0.61.5',
        toVersion: '0.62.2',
      })
    ).toBe(false)
  })
})

describe('sortDiffFiles', () => {
  const files = [
    buildFile({ newPath: 'RnDiffApp/src/a.js', oldPath: 'RnDiffApp/src/a.js' }),
    buildFile({
      newPath: 'RnDiffApp/package.json',
      oldPath: 'RnDiffApp/package.json',
    }),
    buildFile({ newPath: 'RnDiffApp/src/b.js', oldPath: 'RnDiffApp/src/b.js' }),
    buildFile({
      newPath: 'RnDiffApp/android/package.json',
      oldPath: 'RnDiffApp/android/package.json',
    }),
  ]

  it('moves every package.json to the top while preserving the rest', () => {
    const sorted = sortDiffFiles(files)
    const sortedPaths = sorted.map((file) => file.newPath)

    expect(sortedPaths).toEqual([
      'RnDiffApp/package.json',
      'RnDiffApp/android/package.json',
      'RnDiffApp/src/a.js',
      'RnDiffApp/src/b.js',
    ])
  })

  it('stably keeps the non-package.json relative order on every refresh', () => {
    const firstRefresh = sortDiffFiles(files).map((file) => file.newPath)
    const secondRefresh = sortDiffFiles(files).map((file) => file.newPath)

    expect(secondRefresh).toEqual(firstRefresh)

    // A different raw diff order is preserved (after lifting package.json),
    // proving no engine-dependent tie break reshuffles entries.
    const reversedInput = [...files].reverse()
    expect(sortDiffFiles(reversedInput).map((file) => file.newPath)).toEqual([
      'RnDiffApp/android/package.json',
      'RnDiffApp/package.json',
      'RnDiffApp/src/b.js',
      'RnDiffApp/src/a.js',
    ])
  })

  it('does not mutate the incoming array', () => {
    const originalOrder = files.map((file) => file.newPath)
    sortDiffFiles(files)

    expect(files.map((file) => file.newPath)).toEqual(originalOrder)
  })
})

describe('getDiffAnchorId', () => {
  it('encodes a regular file path exactly as the historical share-link format', () => {
    expect(
      getDiffAnchorId({
        oldPath: 'RnDiffApp/android/app/build.gradle',
        newPath: 'RnDiffApp/android/app/build.gradle',
      })
    ).toBe('RnDiffApp-android-app-build.gradle')
  })

  it('keeps renamed and deleted anchors stable', () => {
    expect(
      getDiffAnchorId({
        oldPath: 'RnDiffApp/old-name.js',
        newPath: 'RnDiffApp/new-name.js',
      })
    ).toBe('RnDiffApp-old-name.js-RnDiffApp-new-name.js')

    expect(
      getDiffAnchorId({ oldPath: 'RnDiffApp/gone.js', newPath: '/dev/null' })
    ).toBe('RnDiffApp-gone.js-deleted')
  })
})

describe('completion tracking under randomized clicking (600 toggles)', () => {
  const files = [
    buildFile({
      oldPath: 'RnDiffApp/alpha.json',
      newPath: 'RnDiffApp/alpha.json',
      oldRevision: '000000000',
      newRevision: 'shared-blob',
    }),
    buildFile({
      oldPath: 'RnDiffApp/beta.json',
      newPath: 'RnDiffApp/beta.json',
      oldRevision: '000000000',
      newRevision: 'shared-blob',
    }),
    buildFile({
      oldPath: 'RnDiffApp/gamma.json',
      newPath: 'RnDiffApp/gamma.json',
      oldRevision: '000000000',
      newRevision: 'shared-blob',
    }),
  ]

  // Mirror of DiffViewer.handleCompleteDiff.
  const toggleComplete = (completedDiffs: string[], diffKey: string) => {
    if (completedDiffs.includes(diffKey)) {
      return completedDiffs.filter((completedDiff) => completedDiff !== diffKey)
    }
    return [...completedDiffs, diffKey]
  }

  it('keeps every diff independent and the count consistent at every step', () => {
    const keys = files.map(getDiffKey)
    expect(new Set(keys).size).toBe(files.length)

    let completedDiffs: string[] = []
    const deterministicRandom = (index: number) =>
      (index * 1103515245 + 12345) % keys.length

    for (let clickIndex = 0; clickIndex < 600; clickIndex += 1) {
      const targetKey = keys[deterministicRandom(clickIndex)]
      const beforeToggle: boolean[] = []
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
        beforeToggle.push(completedDiffs.includes(keys[keyIndex]))
      }
      completedDiffs = toggleComplete(completedDiffs, targetKey)

      expect(completedDiffs.length).toBe(new Set(completedDiffs).size)
      for (
        let completedIndex = 0;
        completedIndex < completedDiffs.length;
        completedIndex += 1
      ) {
        expect(keys.includes(completedDiffs[completedIndex])).toBe(true)
      }

      // Only the clicked file flips; every other file keeps its state.
      for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
        const key = keys[fileIndex]
        const wasCompleted = beforeToggle[fileIndex]
        const isCompleted = completedDiffs.includes(key)
        if (key === targetKey) {
          expect(isCompleted).toBe(!wasCompleted)
        } else {
          expect(isCompleted).toBe(wasCompleted)
        }
      }
    }

    // Every file is individually reachable, so the visible total is attainable.
    completedDiffs = []
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      completedDiffs = toggleComplete(completedDiffs, keys[keyIndex])
    }
    expect(completedDiffs.length).toBe(files.length)
  })
})
