import { useMemo } from 'react'
import type { SearchHit } from '../lib/search'
import { groupHitsByUnit } from '../lib/search'

interface Props {
  query: string
  hits: SearchHit[]
  /** Unit currently on the map, so its group can say so. */
  activeUnitId: string
  onGoTo: (hit: SearchHit) => void
  onClose: () => void
}

/** Results overlay - the "where the hell is my drill" view. */
export function SearchPanel({ query, hits, activeUnitId, onGoTo, onClose }: Props) {
  const groups = useMemo(() => groupHitsByUnit(hits), [hits])

  if (!query.trim()) return null

  // The fallback only fires when nothing matched every word, so one check does.
  const partial = hits.length > 0 && !hits[0].matchedAll
  const boxCount = new Set(hits.map((hit) => hit.container?.id ?? 'loose')).size

  return (
    <div className="search-results" role="dialog" aria-label="Search results">
      <div className="search-head">
        <span className="muted small">
          {hits.length} match{hits.length === 1 ? '' : 'es'}
          {hits.length > 0 && ` in ${boxCount} box${boxCount === 1 ? '' : 'es'}`} for “{query}”
        </span>
        <button className="icon-button" onClick={onClose} aria-label="Close search">
          ×
        </button>
      </div>

      {hits.length === 0 && (
        <p className="muted small pad">
          Nothing close enough. Typos are forgiven up to a letter or two — beyond that, try a
          shorter word.
        </p>
      )}

      {partial && (
        <p className="search-note">
          No item matches every word. Showing items that match some, best first.
        </p>
      )}

      {groups.map((group) => (
        <section key={group.unit.id}>
          <h4 className="search-group">
            {group.unit.name}
            <span className="count-pill">{group.hits.length}</span>
            {group.unit.id === activeUnitId && <span className="current-pill">on screen</span>}
          </h4>

          <ul className="hit-list">
            {group.hits.slice(0, 25).map((hit) => (
              <li key={hit.item.id}>
                <button onClick={() => onGoTo(hit)}>
                  <span className="hit-name">
                    {hit.item.name}
                    {hit.item.quantity > 1 && <span className="count-pill">×{hit.item.quantity}</span>}
                    {hit.fuzzy && (
                      <span className="fuzzy-pill" title="Matched allowing for a typo">
                        ≈
                      </span>
                    )}
                  </span>
                  <span className="hit-where">
                    {hit.location.containerName ? hit.location.containerName : 'loose in the unit'}
                  </span>
                  <span className="hit-detail">
                    {hit.location.zone}
                    {hit.location.level ? ` · ${hit.location.level}` : ''}
                  </span>
                  <span className="hit-detail muted">{hit.location.detail}</span>
                  {hit.item.tags.length > 0 && (
                    <span className="tag-row">
                      {hit.item.tags.map((tag) => (
                        <span className="tag" key={tag}>
                          {tag}
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
