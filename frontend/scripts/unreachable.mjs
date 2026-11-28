// Lists source files that src/main.tsx never imports, directly or indirectly.
// The Untitled UI CLI copies whole component folders; run this after `untitledui add` and delete what it prints.
// Usage: node scripts/unreachable.mjs [--delete]
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..', 'src')
const exts = ['.tsx', '.ts', '/index.tsx', '/index.ts']

function resolveImport(from, spec) {
  const base = spec.startsWith('@/') ? join(root, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null
  if (!base) return null
  if (existsSync(base) && statSync(base).isFile()) return base
  for (const ext of exts) if (existsSync(base + ext)) return base + ext
  return null
}

const seen = new Set()
const queue = [join(root, 'main.tsx')]
while (queue.length) {
  const file = queue.pop()
  if (seen.has(file)) continue
  seen.add(file)
  const text = readFileSync(file, 'utf8')
  for (const [, spec] of text.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g)) {
    const target = spec && resolveImport(file, spec)
    if (target && /\.tsx?$/.test(target)) queue.push(target)
  }
}

const all = []
const walk = (dir) => readdirSync(dir).forEach((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : all.push(join(dir, name))))
walk(root)
const unreachable = all.filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts') && !seen.has(f))
for (const f of unreachable) console.log(relative(root, f))
if (process.argv.includes('--delete')) unreachable.forEach((f) => rmSync(f))
