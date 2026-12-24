import { useEffect, useState } from 'react'
import { DesignPreview } from './DesignPreview'
import { Modal } from './Modal'
import type { Document, Projects, Revision } from './projects'

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function Revisions({ p, item, close }: { p: Projects; item: Document; close: () => void }) {
  const [rows, setRows] = useState<Revision[]>([])
  const [more, setMore] = useState(false)
  const [state, setState] = useState<'loading' | '' | 'failed'>('loading')
  const [picked, pick] = useState<Document | null>(null)
  const [error, setError] = useState('')
  const dirty = !p.home && p.dirty
  async function load(before?: number) {
    setState('loading')
    setError('')
    try {
      const page = await p.revisions(item.id, before)
      setRows((old) => (before ? [...old, ...page.revisions] : page.revisions))
      setMore(page.more)
      setState('')
    } catch (e) {
      setError((e as Error).message)
      setState('failed')
    }
  }
  useEffect(() => void load(), [])
  async function open(row: Revision) {
    setError('')
    try {
      pick(await p.revision(item.id, row.revision))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const run = async (action: Promise<boolean>) => {
    if (await action) close()
  }
  return (
    <Modal title="Revisions" close={close}>
      <p>
        Each save of <b>{item.title}</b> is kept. Restoring one saves it again as the newest revision, so nothing
        is lost.
      </p>
      <div className="revisions">
        {rows.map((row) => (
          <button
            key={row.revision}
            className="file"
            aria-pressed={picked?.revision === row.revision}
            onClick={() => void open(row)}
          >
            <b>
              Rev {row.revision}
              {row.revision === item.revision && ' · Current'}
            </b>
            <small>
              {when.format(new Date(row.updatedAt))} · {row.title}
            </small>
          </button>
        ))}
        {more && state !== 'loading' && (
          <button className="file" onClick={() => void load(rows.at(-1)?.revision)}>
            Show earlier revisions
          </button>
        )}
      </div>
      {state === 'loading' && <p role="status">Loading…</p>}
      {(error || p.error) && (
        <p className="problem" role="alert">
          {error || p.error}
        </p>
      )}
      {state === 'failed' && <button onClick={() => void load(rows.at(-1)?.revision)}>Try again</button>}
      {picked && <DesignPreview design={picked.design} />}
      {dirty && picked && <p>Save or undo your current changes first.</p>}
      <div className="row dialog-actions">
        <button
          disabled={!picked || dirty || p.busy}
          onClick={() =>
            void run(
              p.create({
                ...picked!.design,
                title: picked!.title.slice(0, 140) + ' (rev ' + picked!.revision + ')',
              }),
            )
          }
        >
          Open as copy
        </button>
        <button
          className="primary"
          disabled={!picked || picked.revision === item.revision || dirty || p.busy}
          onClick={() => void run(p.restore(item, picked!.design))}
        >
          Restore as new revision
        </button>
      </div>
    </Modal>
  )
}
