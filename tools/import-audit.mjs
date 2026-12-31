#!/usr/bin/env node
// Static browser-module graph audit: verifies every relative import in
// game/src resolves to a file and every named/default binding is exported.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMPORT_RE = /\bimport\s+(?:([A-Za-z_$][\w$]*)\s*,\s*)?(?:\*\s+as\s+[A-Za-z_$][\w$]*|\{([\s\S]*?)\})?\s*from\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
const DECL_EXPORT_RE = /\bexport\s+(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g;
const NAMED_EXPORT_RE = /\bexport\s*\{([\s\S]*?)\}(?:\s*from\s*['"][^'"]+['"])?/g;
const DEFAULT_EXPORT_RE = /\bexport\s+default\b/;

function lineAt(source, index) {
  return source.slice(0, index).split('\n').length;
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
}

function exportedNames(source) {
  const code = stripComments(source);
  const names = new Set();
  for (const match of code.matchAll(DECL_EXPORT_RE)) names.add(match[1]);
  for (const match of code.matchAll(NAMED_EXPORT_RE)) {
    for (const part of match[1].split(',')) {
      const pieces = part.trim().split(/\s+as\s+/);
      if (pieces[0]) names.add((pieces[1] || pieces[0]).trim());
    }
  }
  return { names, hasDefault: DEFAULT_EXPORT_RE.test(code) };
}

function resolveTarget(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [base, `${base}.js`, join(base, 'index.js')];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // Try the next extension candidate.
    }
  }
  return base;
}

export function auditModuleImports(rootDir) {
  const root = resolve(rootDir instanceof URL ? fileURLToPath(rootDir) : rootDir);
  const files = readdirSync(root)
    .filter((name) => name.endsWith('.js'))
    .sort()
    .map((name) => join(root, name));
  const moduleInfo = new Map();
  for (const file of files) moduleInfo.set(file, exportedNames(readFileSync(file, 'utf8')));

  const errors = [];
  let edges = 0;
  let namedImports = 0;

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const code = stripComments(source);
    const fileLabel = relative(root, file);
    for (const match of code.matchAll(IMPORT_RE)) {
      const defaultName = match[1] || '';
      const namedBody = match[2] || '';
      const specifier = match[3] || match[4] || '';
      const line = lineAt(code, match.index);
      const target = resolveTarget(file, specifier);
      edges++;
      if (!target) {
        errors.push(`${fileLabel}:${line} non-relative browser import '${specifier}'`);
        continue;
      }
      if (!moduleInfo.has(target)) {
        errors.push(`${fileLabel}:${line} imports missing module '${specifier}'`);
        continue;
      }
      const info = moduleInfo.get(target);
      if (defaultName && !info.hasDefault) {
        errors.push(`${fileLabel}:${line} default import '${defaultName}' missing from '${specifier}'`);
      }
      for (const part of namedBody.split(',')) {
        const importedName = part.trim().split(/\s+as\s+/)[0]?.trim();
        if (!importedName) continue;
        namedImports++;
        if (!info.names.has(importedName)) {
          errors.push(`${fileLabel}:${line} imports '${importedName}' from '${specifier}', which does not export it`);
        }
      }
    }
  }

  return { files: files.length, edges, namedImports, errors };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const entry = process.argv[2] || join(dirname(dirname(fileURLToPath(import.meta.url))), 'game', 'src');
  const report = auditModuleImports(entry);
  if (report.errors.length) {
    for (const error of report.errors) console.log(`FAIL  ${error}`);
    console.log(`\nImport audit failed: ${report.errors.length} mismatch(es)`);
    process.exitCode = 1;
  } else {
    console.log(`PASS  module graph — ${report.files} modules, ${report.edges} edges, ${report.namedImports} named imports verified`);
  }
}
