import { T } from './i18n'
import { Image as ImageIcon, X } from 'lucide-react'
import type { Picture } from './gateway'

const colors: Record<string, string> = {
  PDF: '#e5484d',
  CSV: '#2e9d58',
  JSON: '#d9822b',
  MD: '#3d4a5c',
  TXT: '#5b6b82',
  LOG: '#5b6b82',
  DOCX: '#2b6bd8',
  PPTX: '#d4572b',
  XLSX: '#1f8a4c',
  HWPX: '#2a9bd1',
}
export function FileBadge({ name }: { name: string }) {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'FILE').toUpperCase()
  return (
    <span className="badge" style={{ background: colors[ext] ?? '#5b6b82' }}>
      {ext.slice(0, 4)}
    </span>
  )
}

export type Card = { name: string; image?: Picture }
// One horizontally scrolling row: photos as square thumbnails, documents as pills.
export function Cards({
  items,
  remove,
  preview,
}: {
  items: Card[]
  remove?: (i: number) => void
  preview?: (pic: Picture) => void
}) {
  return (
    <div className={'cards' + (remove ? ' editing' : '')}>
      {items.map((f, i) =>
        f.image ? (
          <div className="card photo" key={f.name + i}>
            {preview && f.image.data ? (
              <button
                type="button"
                className="photo-btn"
                onClick={() => preview(f.image!)}
                aria-label={T.viewImage(f.name)}
              >
                <img alt={f.name} src={'data:' + f.image.type + ';base64,' + f.image.data} />
              </button>
            ) : (
              <img alt={f.name} src={'data:' + f.image.type + ';base64,' + f.image.data} />
            )}
            {remove && (
              <button className="remove" onClick={() => remove(i)} aria-label={T.removeAttachment(f.name)}>
                <X />
              </button>
            )}
          </div>
        ) : (
          <div className="card doc" key={f.name + i} title={f.name}>
            {/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name) ? (
              <span className="badge" style={{ background: '#6b5bd6' }}>
                <ImageIcon size={14} />
              </span>
            ) : (
              <FileBadge name={f.name} />
            )}
            <span className="name">{f.name}</span>
            {remove && (
              <button className="remove" onClick={() => remove(i)} aria-label={T.removeAttachment(f.name)}>
                <X />
              </button>
            )}
          </div>
        ),
      )}
    </div>
  )
}
