import type { SearchHit } from '../lib/search'

interface Props {
  query: string
  hits: SearchHit[]
  onGoTo: (hit: SearchHit) => void
  onClose: () => void
}

/** Results overlay - the "where the hell is my drill" view. */
export function SearchPanel({ query, hits, onGoTo, onClose }: Props) {
  if (!query.trim()) return null

  return (
    <div className="search-results" role="dialog" aria-label="Search results">
      <div className="search-head">
        <span className="muted small">
          {hits.length} match{hits.length === 1 ? '' : 'es'} for “{query}”
        </span>
        <button className="icon-button" onClick={onClose} aria-label="Close search">
          ×
        </button>
      </div>

      {hits.length === 0 && (
        <p className="muted small pad">
          Nothing matches. Every word has to hit — try just one of them.
        </p>
      )}

      <ul className="hit-list">
        {hits.slice(0, 40).map((hit) => (
          <li key={hit.item.id}>
            <button onClick={() => onGoTo(hit)}>
              <span className="hit-name">
                {hit.item.name}
                {hit.item.quantity > 1 && <span className="count-pill">×{hit.item.quantity}</span>}
              </span>
              <span className="hit-where">
                <strong>{hit.location.unitName}</strong>
                {hit.location.containerName ? ` → ${hit.location.containerName}` : ' → loose'}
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
    </div>
  )
}
