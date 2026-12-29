#!/usr/bin/env node

import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const IGNORED_DIRECTORIES = new Set([
  '.git',
  'coverage',
  'dist',
  'node_modules',
  'out',
  'vendor',
])

const TEXT_EXTENSIONS = new Set([
  '.css',
  '.htm',
  '.html',
  '.js',
  '.json',
  '.jsx',
  '.mjs',
  '.ts',
  '.tsx',
  '.vue',
])

function parseArguments(argv) {
  const options = { format: 'json', root: null }

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--format') {
      options.format = argv[index + 1]
      index += 1
    } else if (!options.root) {
      options.root = argument
    } else {
      throw new Error(`Unexpected argument: ${argument}`)
    }
  }

  if (!options.root) throw new Error('Usage: inspect-connected-app.mjs <path> [--format json|markdown]')
  if (!['json', 'markdown'].includes(options.format)) {
    throw new Error(`Unsupported format: ${options.format}`)
  }

  return options
}

async function walk(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.env') continue
    if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) continue

    const absolutePath = path.join(current, entry.name)
    if (entry.isDirectory()) files.push(...(await walk(root, absolutePath)))
    if (entry.isFile()) files.push(path.relative(root, absolutePath))
  }

  return files.sort()
}

async function readTextFiles(root, files) {
  const contents = new Map()

  await Promise.all(
    files.map(async file => {
      if (!TEXT_EXTENSIONS.has(path.extname(file).toLowerCase())) return
      contents.set(file, await readFile(path.join(root, file), 'utf8'))
    }),
  )

  return contents
}

function readPackage(contents) {
  const source = contents.get('package.json')
  if (!source) return { data: null, error: null }

  try {
    return { data: JSON.parse(source), error: null }
  } catch (error) {
    return { data: null, error: error.message }
  }
}

function dependencyNames(packageData) {
  if (!packageData) return new Set()
  return new Set([
    ...Object.keys(packageData.dependencies || {}),
    ...Object.keys(packageData.devDependencies || {}),
    ...Object.keys(packageData.peerDependencies || {}),
  ])
}

function detectProfile(contents, packageData) {
  const combined = [...contents.values()].join('\n')
  const dependencies = dependencyNames(packageData)
  const hasBuildConfig = [...contents.keys()].some(file =>
    /(^|\/)(vite|webpack|rollup|esbuild|parcel)\.config\./.test(file),
  )
  const bundled = Boolean(packageData && (hasBuildConfig || packageData.scripts?.build))
  const usesVue2DesignSystem =
    dependencies.has('@facilio/design-system') ||
    /@facilio\/design-system|cdnjs\.facilio\.com\/design-system\//.test(combined)
  const usesVue2 = /\bnew\s+Vue\s*\(|vue(?:@|\/)(?:2|2\.)/.test(combined) || usesVue2DesignSystem
  const usesVue3 = /\bcreateApp\s*\(|from\s+['"]vue['"]|vue@3/.test(combined)
  const usesReact = /\bcreateRoot\s*\(|ReactDOM\.(?:render|createRoot)|from\s+['"]react['"]/.test(combined)
  const usesRawDsmCore = /@facilio\/dsm-core|dsm-core\.esm/.test(combined)
  const usesCustomElements = /<f-[a-z0-9-]+/.test(combined) || usesRawDsmCore

  if (dependencies.has('react') || dependencies.has('react-dom')) {
    return { profile: 'REACT_BUNDLED', confidence: 'high', bundled: true }
  }
  if (dependencies.has('vue')) {
    const version = packageData.dependencies?.vue || packageData.devDependencies?.vue || ''
    if (/^[~^]?2\./.test(version)) {
      return {
        profile: usesRawDsmCore ? 'VUE2_STENCIL_ELEMENTS' : 'VUE2_DESIGN_SYSTEM',
        confidence: 'high',
        bundled,
      }
    }
    return { profile: 'VUE3_BUNDLED', confidence: 'high', bundled: true }
  }
  if (usesVue2 && usesRawDsmCore && !usesVue2DesignSystem) {
    return { profile: 'VUE2_STENCIL_ELEMENTS', confidence: 'high', bundled: false }
  }
  if (usesVue2 || usesVue2DesignSystem) {
    return { profile: 'VUE2_DESIGN_SYSTEM', confidence: 'high', bundled: false }
  }
  if (usesVue3 && !usesReact) return { profile: 'VUE3_CDN', confidence: 'high', bundled: false }
  if (usesReact && !usesVue3) return { profile: 'REACT_CDN', confidence: 'high', bundled: false }
  if (usesCustomElements && !usesReact && !usesVue3) {
    return { profile: 'VANILLA_CUSTOM_ELEMENTS', confidence: 'high', bundled: false }
  }
  if ([usesVue3, usesReact, usesCustomElements].filter(Boolean).length > 1) {
    return { profile: 'OTHER_OR_MIXED', confidence: 'high', bundled }
  }
  return { profile: 'OTHER_OR_MIXED', confidence: 'low', bundled }
}

function lineNumber(source, offset) {
  return source.slice(0, offset).split('\n').length
}

function extractHtmlReferences(source) {
  const references = []
  const pattern = /\b(?:src|href)\s*=\s*(["'])(.*?)\1/giu
  for (const match of source.matchAll(pattern)) {
    references.push({ value: match[2].trim(), line: lineNumber(source, match.index) })
  }
  return references
}

function isLocalReference(reference) {
  if (!reference || reference.startsWith('#') || reference.includes('{{')) return false
  return !/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/iu.test(reference)
}

function normalizeReference(htmlFile, reference) {
  const withoutQuery = reference.split(/[?#]/u, 1)[0]
  try {
    return path.normalize(path.join(path.dirname(htmlFile), decodeURIComponent(withoutQuery)))
  } catch {
    return path.normalize(path.join(path.dirname(htmlFile), withoutQuery))
  }
}

function finding(ruleId, severity, file, line, summary, evidence) {
  return { ruleId, severity, file, line, summary, evidence }
}

function findImport(contents, packageName) {
  const escapedName = packageName.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const pattern = new RegExp(
    `(?:from\\s+|import\\s*(?:\\(\\s*)?|require\\s*\\(\\s*)['"]${escapedName}(?:/[^'"]*)?['"]`,
    'u',
  )

  for (const [file, source] of contents) {
    if (!/\.(?:js|jsx|mjs|ts|tsx|vue)$/iu.test(file)) continue
    const match = pattern.exec(source)
    if (match) return { file, line: lineNumber(source, match.index), evidence: match[0] }
  }

  return null
}

function findSourceMatch(contents, pattern) {
  for (const [file, source] of contents) {
    if (!/\.(?:js|jsx|mjs|ts|tsx)$/iu.test(file)) continue
    const match = pattern.exec(source)
    if (match) return { file, line: lineNumber(source, match.index), evidence: match[0] }
  }

  return null
}

function inspect(root, files, contents, packageResult) {
  const findings = []
  const htmlFiles = files.filter(file => /\.html?$/iu.test(file))
  const fileSet = new Set(files.map(file => path.normalize(file)))
  const combined = [...contents.values()].join('\n')

  if (packageResult.error) {
    findings.push(
      finding('invalid-json', 'high', 'package.json', 1, 'package.json is not valid JSON', packageResult.error),
    )
  }

  for (const [file, source] of contents) {
    if (!file.endsWith('.json') || file === 'package.json') continue
    try {
      JSON.parse(source)
    } catch (error) {
      findings.push(finding('invalid-json', 'high', file, 1, 'JSON file cannot be parsed', error.message))
    }
  }

  const externalResources = []
  for (const htmlFile of htmlFiles) {
    const source = contents.get(htmlFile) || ''
    for (const reference of extractHtmlReferences(source)) {
      if (/^http:\/\//iu.test(reference.value)) {
        findings.push(
          finding(
            'insecure-resource',
            'high',
            htmlFile,
            reference.line,
            'External resource uses insecure HTTP',
            reference.value,
          ),
        )
      }
      if (/^https?:\/\//iu.test(reference.value)) externalResources.push(reference.value)
      if (!isLocalReference(reference.value)) continue

      const target = normalizeReference(htmlFile, reference.value)
      if (target && !fileSet.has(target)) {
        findings.push(
          finding(
            'missing-local-resource',
            'high',
            htmlFile,
            reference.line,
            `Referenced local resource does not exist: ${target}`,
            reference.value,
          ),
        )
      }
    }
  }

  const sdkScripts = [...combined.matchAll(/static\.facilio\.com\/apps-sdk\/[^'"\s<]+/giu)].map(
    match => match[0],
  )
  const sdkUsage = /\bFacilioAppSDK\b/u.test(combined)
  const sdkInitializations = (combined.match(/FacilioAppSDK\.(?:init|initSync)\s*\(/gu) || []).length

  if (sdkUsage && sdkScripts.length === 0) {
    findings.push(
      finding(
        'sdk-not-loaded',
        'high',
        htmlFiles[0] || files[0] || '.',
        1,
        'FacilioAppSDK is used but no hosted SDK script was found',
        'FacilioAppSDK',
      ),
    )
  }
  if (sdkInitializations > 1) {
    findings.push(
      finding(
        'multiple-sdk-initialization',
        'high',
        '.',
        1,
        `Found ${sdkInitializations} SDK initialization calls`,
        'FacilioAppSDK.init/initSync',
      ),
    )
  }
  if (new Set(sdkScripts).size > 1) {
    findings.push(
      finding('multiple-sdk-versions', 'high', '.', 1, 'Multiple SDK URLs are loaded', [...new Set(sdkScripts)]),
    )
  }

  const profile = detectProfile(contents, packageResult.data)
  const nativeDsmImport = findImport(contents, '@facilio/facilio-mobile-dsm')
  if (profile.profile.startsWith('VUE2_') && nativeDsmImport) {
    findings.push(
      finding(
        'vue2-react-native-dsm',
        'high',
        nativeDsmImport.file,
        nativeDsmImport.line,
        'Vue 2 Connected App imports the React Native mobile DSM',
        nativeDsmImport.evidence,
      ),
    )
  }
  const reactVersion =
    packageResult.data?.dependencies?.react || packageResult.data?.devDependencies?.react || ''
  const usesReact19 = /^[~^]?19(?:\.|$)/u.test(reactVersion) || /(?:react|react-dom)@19(?:[./?'"]|$)/u.test(combined)
  const removedReactDomApi = findSourceMatch(
    contents,
    /\bReactDOM\.(?:render|hydrate|unmountComponentAtNode|findDOMNode)\s*\(/u,
  )
  if (profile.profile.startsWith('REACT_') && usesReact19 && removedReactDomApi) {
    findings.push(
      finding(
        'react19-removed-dom-api',
        'high',
        removedReactDomApi.file,
        removedReactDomApi.line,
        'React 19 app calls a removed ReactDOM API',
        removedReactDomApi.evidence,
      ),
    )
  }
  return {
    root,
    ...profile,
    entryFiles: htmlFiles,
    fileCount: files.length,
    sdk: {
      urls: [...new Set(sdkScripts)],
      initializationCalls: sdkInitializations,
    },
    externalResources: [...new Set(externalResources)].sort(),
    findings,
  }
}

function toMarkdown(result) {
  const lines = [
    '# Connected App Inspection',
    '',
    `- Profile: \`${result.profile}\` (${result.confidence} confidence)`,
    `- Delivery: ${result.bundled ? 'bundled' : 'browser/no-bundler or unknown'}`,
    `- Entry files: ${result.entryFiles.length ? result.entryFiles.map(file => `\`${file}\``).join(', ') : 'none detected'}`,
    `- Files inspected: ${result.fileCount}`,
    `- SDK initialization calls: ${result.sdk.initializationCalls}`,
    '',
    '## Deterministic findings',
    '',
  ]

  if (result.findings.length === 0) lines.push('None.')
  for (const item of result.findings) {
    lines.push(`- [${item.severity}] ${item.summary} — \`${item.file}:${item.line}\``)
  }

  lines.push('', '> This inventory does not replace semantic code review or runtime verification.')
  return lines.join('\n')
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  const root = path.resolve(options.root)
  const rootStats = await stat(root)
  if (!rootStats.isDirectory()) throw new Error(`Expected a directory: ${root}`)

  const files = await walk(root)
  const contents = await readTextFiles(root, files)
  const packageResult = readPackage(contents)
  const result = inspect(root, files, contents, packageResult)
  process.stdout.write(options.format === 'markdown' ? `${toMarkdown(result)}\n` : `${JSON.stringify(result, null, 2)}\n`)
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
