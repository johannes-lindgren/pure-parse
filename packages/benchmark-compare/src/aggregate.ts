// Combines the results of several machines into one Markdown comment.
//
//   node src/aggregate.ts --base-label <name> --head-label <name>
//     [--markdown <file>] <result.json>...
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { report, type RunResult } from './report.ts'

const { values: args, positionals: files } = parseArgs({
  allowPositionals: true,
  options: {
    'base-label': { type: 'string', default: 'base' },
    'head-label': { type: 'string', default: 'head' },
    markdown: { type: 'string' },
  },
})

if (files.length === 0) throw new Error('No result files given')

const runs = files.map(
  (file) => JSON.parse(readFileSync(file, 'utf8')) as RunResult,
)

const markdown = report(runs, {
  base: args['base-label'],
  head: args['head-label'],
})
if (args.markdown) writeFileSync(args.markdown, markdown)
console.log(markdown)
