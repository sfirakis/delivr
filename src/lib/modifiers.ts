/**
 * Rules for the choices of one menu item («Μέγεθος», «Extras»…).
 * The store sets them in ModifierEditor and the item sheet applies them when an
 * item is added. The server does not check them: place_order only prices the
 * ids it gets, and a cart saved before this rule can still lack a choice.
 */
export interface ModifierRules {
  id: string
  is_required: boolean
  min_select: number
  max_select: number
  modifiers: { id: string; is_default: boolean }[]
}

export type Picks = Record<string, boolean>

export const maxPicks = (g: ModifierRules) => Math.max(1, g.max_select || 1)

/** Never more than the group can give: a badly set group must not block the sale. */
export const minPicks = (g: ModifierRules) =>
  Math.min(g.is_required ? Math.max(1, g.min_select || 0) : 0, maxPicks(g), g.modifiers.length)

export const countPicks = (g: ModifierRules, picks: Picks) =>
  g.modifiers.filter(m => picks[m.id]).length

export function defaultPicks(groups: ModifierRules[]): Picks {
  const out: Picks = {}
  for (const g of groups)
    for (const m of g.modifiers.filter(x => x.is_default).slice(0, maxPicks(g))) out[m.id] = true
  return out
}

export function togglePick(g: ModifierRules, picks: Picks, id: string): Picks {
  const next = { ...picks }
  if (next[id]) { delete next[id]; return next }
  if (maxPicks(g) === 1) for (const m of g.modifiers) delete next[m.id]
  else if (countPicks(g, picks) >= maxPicks(g)) return picks
  next[id] = true
  return next
}

export const missingGroups = <G extends ModifierRules>(groups: G[], picks: Picks): G[] =>
  groups.filter(g => countPicks(g, picks) < minPicks(g))
