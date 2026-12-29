# The Vibe app file store — the whole flow

Requires `@facilio/vibe-sdk` **v0.2.1+**. **Runtime-only** — there is no `facilio vibe files` CLI command and no author-time upload path.

---

## 0. The mental model

```
  browser                                     vibe-server
┌───────────────────────┐                ┌──────────────────────────────────────┐
│ <input type="file">   │                │ app resolved from the request HOST    │
│        │              │  multipart     │ (the subdomain the browser is on)     │
│  vibe.uploadFile(f) ──┼───────────────▶│ POST /api/runtime/files               │
│        │              │                │        │                              │
│        ▼              │                │        ▼                              │
│  { fileId: 4821, … }  │◀───────────────┤ stored, id minted, path never exposed │
└───────────────────────┘                └──────────────────────────────────────┘
        │
        ├─▶ keep in component state          (render it back)
        ├─▶ store in an app-DB column        (attach to a record)
        └─▶ vibe.executeAgent(…, {fileIds})  (let a model read it)
```

Three properties follow, and they explain every rule below:

- **App scope comes from the host.** You never pass an app id. A deployed app can only touch its own files.
- **`fileId` is the only handle.** The storage path is never returned to the browser. Lose the id and, as far as your app is concerned, you've lost the file.
- **Uploads are append-only.** Two uploads of `photo.png` are two files with two ids. No overwrite, no dedup.

---

## 1. `vibe.uploadFile(file, name?)`

```ts
const stored = await vibe.uploadFile(file);            // File from an <input>
const stored = await vibe.uploadFile(blob, 'signature.png');   // Blob needs a name
```

| Arg | Type | Notes |
|---|---|---|
| `file` | `File \| Blob` | Required. |
| `name` | `string` | Overrides the filename recorded server-side. **Required in practice for a `Blob`** — a Blob has no name of its own (canvas export, pasted screenshot, generated PDF). |

Returns a `VibeFile`:

```ts
interface VibeFile {
  fileId: number;              // the durable handle — this is what you keep
  fileName: string;
  contentType: string | null;
  size: number | null;         // bytes
  uploadedTime: number | null; // epoch ms
  uploadedBy: number | null;   // user id
}
```

**Do not set a `Content-Type` header yourself.** The SDK sends `multipart/form-data` and lets the browser generate the multipart boundary — only the browser knows it. Hand-setting the header produces a request the server can't parse. (This is the one thing people get wrong when they try to bypass the SDK.)

---

## 2. `vibe.listFiles()`

```ts
const files: VibeFile[] = await vibe.listFiles();   // this app's files, newest first
```

Useful for a "recent uploads" panel or an admin view. It is **not** a substitute for storing ids next to your own records — the store has no notion of which inspection or work order a file belongs to. That link is yours to keep.

---

## 3. `vibe.downloadFile(fileId)`

```ts
const blob = await vibe.downloadFile(4821);
const url = URL.createObjectURL(blob);
imgEl.src = url;
// …when done:
URL.revokeObjectURL(url);
```

For a file the **user just picked**, skip this entirely — `URL.createObjectURL(file)` renders the local `File` with no round trip. `downloadFile` is for rendering or re-reading something you only hold an id for (a page reload later, another user, another device).

Always `revokeObjectURL` when the element unmounts, or the blob leaks for the life of the page.

---

## 4. `vibe.deleteFile(fileId)`

```ts
await vibe.deleteFile(4821);
```

**Soft delete** — reads stop serving it immediately. Worth calling whenever a user removes an attachment before submitting; otherwise the upload sits there unreferenced.

---

## 5. Patterns

### React — pick, preview, keep the id, clean up on remove

```tsx
import { useState } from 'react';
import { createVibe } from '@facilio/vibe-sdk';

const vibe = createVibe();
const MAX_BYTES = 10 * 1024 * 1024;   // a limit YOUR app chooses, not a platform cap

export function AttachmentField({ onChange }: { onChange: (ids: number[]) => void }) {
  const [items, setItems] = useState<{ id: number; name: string; preview: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';                       // let the same file be re-picked
    if (!file) return;

    // Validate before spending an upload.
    if (!/^image\//.test(file.type)) return setError('Images only.');
    if (file.size > MAX_BYTES) return setError('Max 10 MB.');

    setBusy(true);
    setError(null);
    try {
      const stored = await vibe.uploadFile(file);
      // Preview from the local File — no round trip needed.
      const next = [...items, { id: stored.fileId, name: stored.fileName, preview: URL.createObjectURL(file) }];
      setItems(next);
      onChange(next.map(i => i.id));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    const item = items.find(i => i.id === id);
    if (item) URL.revokeObjectURL(item.preview);
    const next = items.filter(i => i.id !== id);
    setItems(next);
    onChange(next.map(i => i.id));
    // Don't leave the upload orphaned.
    try { await vibe.deleteFile(id); } catch { /* already gone — fine */ }
  }

  return (
    <div>
      <input type="file" accept="image/*" onChange={pick} disabled={busy} />
      {error && <p role="alert">{error}</p>}
      {items.map(i => (
        <figure key={i.id}>
          <img src={i.preview} alt={i.name} width={120} />
          <button onClick={() => remove(i.id)}>Remove</button>
        </figure>
      ))}
    </div>
  );
}
```

### Vanilla — upload and render back from the id

Use this only in an existing single-file HTML app. New apps use the React pattern above. `unpkg.com` is allowed, so the CDN script loads with no extra setup.

```html
<input id="pick" type="file" />
<img id="shot" alt="" />
<script src="https://unpkg.com/@facilio/vibe-sdk"></script>
<script>
  const vibe = VibeSDK.createVibe();
  document.getElementById('pick').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const stored = await vibe.uploadFile(file);
    localStorage.setItem('lastFileId', String(stored.fileId));

    // Re-read it from the server by id (what you'd do after a reload).
    const blob = await vibe.downloadFile(stored.fileId);
    document.getElementById('shot').src = URL.createObjectURL(blob);
  };
</script>
```

### Persisting the id alongside app data

The file store holds bytes; **your app holds meaning**. Store the id where the record lives:

```ts
const photo = await vibe.uploadFile(file);
await vibe.executeFunction('inspections', 'addPhoto', {
  inspectionId,
  fileId: photo.fileId,
  fileName: photo.fileName,
});
```

Then, on the next page load, read the ids back from your table and `downloadFile` each one. Same idea if the file belongs on a Facilio record — pass the id through the relevant connection action (`build-connections`).

### Sending a file to an AI agent

```ts
const doc = await vibe.uploadFile(file);
const res = await vibe.executeAgent('invoice-reader', 'Extract the totals.', {
  fileIds: [doc.fileId],
});
```

- `image/*` → the model's **vision input**; everything else is **extracted into its context** as text.
- **Max 10 files per run.**
- Attachments belong to the run they're sent with. For a **stateful** agent the thread already remembers them — **don't re-send the same ids next turn.**
- Full agent surface: load `build-ai-agents`.

---

## 6. Errors

Every method throws `VibeError` with `.message` and, when available, `.status`.

| Symptom | Cause | Fix |
|---|---|---|
| `vibe.uploadFile is not a function` | `@facilio/vibe-sdk` older than 0.2.1 | Upgrade the dependency; don't hand-roll a `fetch` to a guessed URL |
| `file is required` | Called with `undefined` (e.g. user cancelled the picker) | Guard on `e.target.files?.[0]` |
| Server can't parse the upload | A `Content-Type` header was set manually | Let the browser set it — the SDK already does the right thing |
| Filename recorded as `undefined` | A `Blob` uploaded with no `name` | Pass the second argument: `uploadFile(blob, 'name.png')` |
| `uploadFile … failed: 401` | No signed-in session, for example a visitor of a public app | Surface `err.message`. Do not call `vibe.login()` from this catch block. |
| `downloadFile <id> failed: 404` | Id doesn't belong to this app, or the file was deleted | Confirm with `listFiles()`; ids are app-scoped |
| Duplicate files piling up | Every upload mints a new id — no overwrite | `deleteFile` the old id when replacing an attachment |
| Image preview goes blank after navigation | Object URL revoked, or never created from a persisted id | Re-render via `downloadFile(fileId)` |

## 7. Pre-ship checklist

- [ ] Type and size validated **before** upload, with a clear user-facing message.
- [ ] Every `fileId` you care about is persisted somewhere durable (app DB, Facilio record, function payload) — not just component state.
- [ ] `Blob` uploads pass an explicit name.
- [ ] Removing an attachment calls `deleteFile` so nothing is orphaned.
- [ ] `URL.revokeObjectURL` on unmount for every object URL created.
- [ ] Access to a file is gated by your own record-level check, not by possession of the id alone.
- [ ] If files go to an agent: ≤ 10 per run, not re-sent on later stateful turns, and the UI tells the user a model will read them.
