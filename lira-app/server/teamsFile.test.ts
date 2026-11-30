import { describe, expect, it } from 'vitest'
import { teamsFileProblem } from './teamsFile.ts'

const ana = { key: 'ana', name: 'Ana Rao', email: 'ana@x.co' }
const valid = {
  lira_team_directory: { ana },
  lira_teams: [{ id: 't1', name: 'QA', memberKeys: ['ana'] }],
  'lira_scope_team:space:1': ['ana'],
  'lira_scope_teams:space:1': ['t1'],
}

describe('the teams file check', () => {
  it('accepts a good file, an empty one, and no teams file at all', () => {
    expect(teamsFileProblem(valid)).toBeUndefined()
    expect(teamsFileProblem({})).toBeUndefined()
    expect(teamsFileProblem(undefined)).toBeUndefined()
  })

  it('error: refuses a person with a field it does not know', () => {
    expect(teamsFileProblem({ lira_team_directory: { ana: { ...ana, role: 'admin' } } })).toMatch(/^lira_team_directory:/)
  })

  it('error: refuses a bad email and says so without repeating it', () => {
    const problem = teamsFileProblem({ lira_team_directory: { ana: { ...ana, email: 'secret-not-an-email' } } })
    expect(problem).toBe('lira_team_directory: Enter a valid email address')
  })

  it('error: refuses an oversized name', () => {
    expect(teamsFileProblem({ lira_teams: [{ id: 't1', name: 'x'.repeat(81), memberKeys: [] }] })).toMatch(/^lira_teams:/)
  })

  it('error: refuses the wrong type of value', () => {
    expect(teamsFileProblem({ lira_teams: 'not a list' })).toMatch(/^lira_teams:/)
    expect(teamsFileProblem({ 'lira_scope_team:space:1': { ana: true } })).toMatch(/^lira_scope_team:space:1:/)
    expect(teamsFileProblem([])).toBe('The teams file must be an object')
    expect(teamsFileProblem('x')).toBe('The teams file must be an object')
  })

  it('error: refuses a file that tries to reach the prototype', () => {
    const hostile = JSON.parse('{"lira_team_directory":{"__proto__":{"key":"__proto__","name":"x","email":""}}}')
    expect(teamsFileProblem(hostile)).toBe('The teams file holds a key that is not allowed')
  })

  it('error: refuses more than 200 teams', () => {
    const lira_teams = Array.from({ length: 201 }, (_, i) => ({ id: `t${i}`, name: 'T', memberKeys: [] }))
    expect(teamsFileProblem({ lira_teams })).toMatch(/^lira_teams:/)
  })

  it('error: refuses a key that does not belong in the teams file', () => {
    expect(teamsFileProblem({ lira_theme: 'dark' })).toBe('The teams file does not hold "lira_theme"')
  })
})
