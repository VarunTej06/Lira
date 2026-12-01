import { schemaForTeamsKey } from '../src/utils/peopleSchema.ts'
import { hasPrototypePollution } from './guard.ts'

/**
 * Checks the entries of the "teams" file before they are written. Returns what is wrong, or undefined when all is well.
 * The message names the key and the rule, never a person's name or email, so it is safe to show and to log.
 */
export function teamsFileProblem(entries: unknown): string | undefined {
  if (entries === undefined) return undefined
  if (typeof entries !== 'object' || entries === null || Array.isArray(entries)) return 'The teams file must be an object'
  if (hasPrototypePollution(entries)) return 'The teams file holds a key that is not allowed'
  for (const [key, value] of Object.entries(entries)) {
    const schema = schemaForTeamsKey(key)
    if (!schema) return `The teams file does not hold "${key.slice(0, 40)}"`
    const result = schema.safeParse(value)
    if (!result.success) {
      const issue = result.error.issues[0]
      return `${key.slice(0, 40)}: ${issue?.message ?? 'not valid'}`
    }
  }
  return undefined
}
