---
name: build-files
description: "The Vibe app's own file store — upload, list, download, and soft-delete files at RUNTIME from the browser with `vibe.uploadFile(file)`, `vibe.listFiles()`, `vibe.downloadFile(fileId)`, `vibe.deleteFile(fileId)`. Each upload returns a durable `fileId` you hold in state, store beside your own records, or pass to an AI agent as an attachment (`vibe.executeAgent(linkName, input, { fileIds })`). Trigger on 'let users upload a file/photo/PDF in my app', 'attach an image', 'file input', 'drag and drop upload', 'store an uploaded document', 'show/download an uploaded file', 'attach a photo to an inspection', `vibe.uploadFile`, `fileId`, `fileIds`, or any attachment/upload flow inside a Vibe app. Runtime-only — there is NO `facilio vibe files` CLI command. Requires `@facilio/vibe-sdk` v0.2.1+."
metadata:
  version: "0.2.0"
---

Every Vibe app has a **private file store**. It is a **runtime-only** surface: files are uploaded by the signed-in user from the browser through `@facilio/vibe-sdk` (v0.2.1+). There is **no CLI command** for it — don't look for `facilio vibe files`, and don't invent an endpoint.

The unit of currency is the **`fileId`**: a number returned on upload that is the durable handle for everything downstream. The underlying storage path is never exposed to the browser.

## How It Works

1. **Check the SDK version** — `vibe.uploadFile` needs `@facilio/vibe-sdk` **v0.2.1+**. If the method is missing, upgrade the dependency; do not fall back to a hand-rolled `fetch` against a guessed URL.
2. **Upload and keep the `fileId`** — `const f = await vibe.uploadFile(file)` → `{ fileId, fileName, contentType, size, uploadedTime, uploadedBy }`. Put `f.fileId` in component state, in an app-DB column, or in the payload of a connection action. **Losing the id is losing the file** as far as your app is concerned.
3. **Name a `Blob` explicitly** — a `File` from an `<input type="file">` carries its own name; a `Blob` (canvas export, pasted screenshot, generated PDF) does not. Pass the second argument: `vibe.uploadFile(blob, 'signature.png')`.
4. **Preview from the local File, not a round trip** — for a file the user just picked, use `URL.createObjectURL(file)`. `downloadFile(fileId)` is for rendering something you only hold an id for.
5. **Delete on cancel** — if the user removes an attachment before submitting, call `vibe.deleteFile(fileId)`. Otherwise the upload is left unreferenced. Deletes are **soft**; reads stop serving the file immediately.
6. **Attach to an agent when the model needs to see it** — upload first, then `vibe.executeAgent(linkName, input, { fileIds: [id] })`. Max **10 files per run**; images go to the model's vision input, everything else is extracted into its context. Load `build-ai-agents` for that flow.
7. **Load `references/files-basics.md`** for full signatures, the upload-form gotcha, React/vanilla patterns, and the error table.

## Triggers

Use this skill for: "let users upload a file", "upload a photo/image/PDF/CSV in my app", "file input", "drag and drop upload", "attach a document", "attach a photo to an inspection/work order", "show the uploaded file", "download a stored file", "delete an attachment", "list uploaded files", `vibe.uploadFile`, `vibe.listFiles`, `vibe.downloadFile`, `vibe.deleteFile`, `fileId`, `fileIds`, `VibeFile`, or any attachment flow inside a Vibe app.

**Not** for: CSV → database table (that's `facilio vibe db import`, load `build-db`), the app's own static assets (those ship in the deploy bundle, load `build-basics`), or app branding images (`facilio vibe app thumbnail / logo`).

## Security Checklist

- **Uploads are scoped to the app and require a signed-in user.** The server resolves the app from the request host — the browser never names an app, and one app cannot read another's files.
- **`fileId` is a handle, not an authorization.** If a file is tied to a record (an inspection, a tenant request), store that link yourself and check it before showing the file to a different user. The file store does not enforce your app's row-level rules.
- **Uploads are never overwritten.** Two uploads of `photo.png` are two files with two ids — no silent clobbering, but also no dedup. Clean up abandoned uploads with `deleteFile`.
- **Validate on the client before uploading** — type and size. A file input accepts anything the user drags in; check `file.type` / `file.size` and reject early with a clear message.
- **Attaching a file to an agent sends it to a model provider.** Say so in the UI when the app accepts documents or photos.
- **Never render an uploaded file's contents as HTML.** Treat downloaded bytes and any extracted text as untrusted input.

## References

| Reference | Load when the query is about… |
|-----------|-------------------------------|
| `references/files-basics.md` | Full SDK surface (`uploadFile` / `listFiles` / `downloadFile` / `deleteFile`), the `VibeFile` shape, the multipart `Content-Type` gotcha, React + vanilla upload patterns, persisting ids alongside app data, agent attachments, and the error table. |

## Related

| Need | Load |
|------|------|
| Send an uploaded file to an LLM agent | `build-ai-agents` |
| Store the `fileId` alongside the app's own records | `build-db` |
| Server-side processing of an uploaded file | `build-functions` |
| Push a file into Facilio CMMS or an external app | `build-connections` |
