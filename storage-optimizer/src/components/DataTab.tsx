import { useState } from 'react'
import type { Database } from '../types'
import { parseImport } from '../data/persistence'
import { demoDatabase } from '../data/demo'
import { actions } from '../data/store'

interface Props {
  db: Database
  onWarn: (message: string) => void
}

/**
 * Export/import is the whole backup story while this is single-user and
 * localStorage-backed. Clearing browser data would otherwise lose everything.
 */
export function DataTab({ db, onWarn }: Props) {
  const [pasted, setPasted] = useState('')

  const json = JSON.stringify(db, null, 2)

  const download = () => {
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `storage-optimizer-backup.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const importJson = (text: string) => {
    const result = parseImport(text)
    if (!result.ok) {
      onWarn(result.error)
      return
    }
    const message =
      `Replace everything with this file? ${result.db.units.length} unit(s), ` +
      `${result.db.containers.length} box(es), ${result.db.items.length} item(s).`
    if (!window.confirm(message)) return
    actions.replaceDatabase(result.db)
    setPasted('')
  }

  return (
    <div className="tab-body">
      <section className="card">
        <h2>Backup</h2>
        <p className="muted small">
          Everything lives in this browser's local storage. Clearing site data wipes it, so download
          a copy after a big packing session.
        </p>
        <div className="button-row">
          <button className="primary" onClick={download}>
            Download JSON backup
          </button>
          <button onClick={() => navigator.clipboard?.writeText(json)}>Copy to clipboard</button>
        </div>
        <p className="muted small">
          {db.units.length} unit(s) · {db.containerTypes.length} box size(s) ·{' '}
          {db.containers.length} placed box(es) · {db.items.length} item(s)
        </p>
      </section>

      <section className="card">
        <h2>Restore</h2>
        <input
          type="file"
          accept="application/json"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (!file) return
            file.text().then(importJson)
            event.target.value = ''
          }}
        />
        <p className="muted small">…or paste the JSON directly:</p>
        <textarea
          value={pasted}
          rows={6}
          placeholder='{"version":1,"units":[…]}'
          onChange={(event) => setPasted(event.target.value)}
        />
        <div className="button-row">
          <button onClick={() => importJson(pasted)} disabled={!pasted.trim()}>
            Restore from pasted JSON
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Stress-test scene</h2>
        <p className="muted small">
          A packed 9' × 6' unit with a 9' ceiling: fourteen boxes, a three-high stack, and 24 items
          to search. Useful for seeing how the map behaves when a unit is genuinely full.
        </p>
        <button
          onClick={() => {
            if (
              window.confirm(
                'Load the stress-test scene? This replaces everything currently in this browser.',
              )
            )
              actions.replaceDatabase(demoDatabase())
          }}
        >
          Load stress-test scene
        </button>
      </section>

      <section className="card">
        <h2>Start over</h2>
        <p className="muted small">
          Deletes every unit, box, and item in this browser and returns to a single empty 10' × 10'
          unit.
        </p>
        <button
          className="danger"
          onClick={() => {
            if (window.confirm('Erase all storage-unit data in this browser? This cannot be undone.'))
              actions.reset()
          }}
        >
          Erase everything
        </button>
      </section>
    </div>
  )
}
