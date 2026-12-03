// "Add a scarf" form: the browser version of `npm run add-scarf`. Photos are resized here with a
// canvas (sharp only runs in Node), then the photos and scarves.json are committed in one commit.
import type { Scarf } from '../../pipeline/lib/types.ts';
import { editScarf, nextScarfId, PHOTO_SIZE, removeScarf, scarfInputOf, STATUSES, THUMB_SIZE, thumbOf, TYPES, type PhotoEdit, type ScarfEdit, type ScarfInput, type ScarfRemoval } from '../../pipeline/lib/scarves.ts';
import type { CatalogClub } from './data.ts';
import { html, type Html } from './html.ts';

export const SCARVES_PATH = 'data/collection/scarves.json';
export const PHOTOS_DIR = 'assets/photos';

/**
 * The scarf form: empty for "Add a scarf", filled in (with the existing photos, each with a Remove tick) for
 * "Edit scarf". The add form is the one with id scarf-form; the edit form has its own id so each save handler
 * finds its form.
 */
export function scarfFormView(c: CatalogClub, existing?: Scarf): Html {
  const v: ScarfInput = existing ? scarfInputOf(existing) : {};
  const text = (name: keyof ScarfInput) => v[name] ?? '';
  return html`
    <form id="${existing ? 'scarf-edit-form' : 'scarf-form'}" class="editor" data-qid="${c.qid}" ${existing && html`data-scarf="${existing.id}"`}>
      <p class="muted">${existing ? 'New photos' : 'Photos'} are resized in this browser to ${PHOTO_SIZE} px plus a ${THUMB_SIZE} px thumbnail; location and other
        metadata are dropped. The photos and <code>data/collection/scarves.json</code> are committed together.
        ${existing && 'A photo you tick Remove on is deleted from the repository when you save.'}</p>
      <fieldset>
        <legend>Scarf</legend>
        ${existing &&
        html`<div class="row" id="club-move" data-qid="${c.qid}" data-name="${c.name}">
          <span>Club</span>
          <span id="club-current"><strong>${c.name}</strong></span>
          <input type="hidden" name="club" value="${c.qid}">
          <button type="button" id="club-move-reset" hidden>Keep here</button>
          <details class="club-picker">
            <summary>Move to another club</summary>
            <input type="search" id="move-search" placeholder="Search clubs" autocomplete="off" aria-label="Search clubs">
            <ul id="move-results" class="move-results"></ul>
          </details>
        </div>`}
        <label class="row">Status <select name="status">${STATUSES.map((s) => html`<option value="${s}" ${s === (v.status ?? 'owned') && 'selected'}>${s}</option>`)}</select></label>
        <label class="row">Type <select name="type"><option value="">not set</option>${TYPES.map((t) => html`<option value="${t}" ${t === v.type && 'selected'}>${t}</option>`)}</select></label>
        ${existing?.photos?.length &&
        html`<div class="photos" id="photo-order">
          ${existing.photos.map(
            (p) => html`<figure class="photo-edit">
              <input type="hidden" name="photo" value="${p}">
              <img src="${photoThumbUrl(p)}" alt="Scarf photo" loading="lazy">
              <span class="photo-controls">
                <button type="button" data-photo-move="-1" aria-label="Move this photo earlier">◀</button>
                <button type="button" data-photo-move="1" aria-label="Move this photo later">▶</button>
                <label><input type="checkbox" name="remove" value="${p}"> Remove</label>
              </span>
            </figure>`,
          )}
        </div>
        <p class="muted">The first photo is the cover: it is the one the wall and the club lists show. New photos are added last.</p>`}
        ${photoPicker(existing ? 'Add photos' : 'Photos')}
      </fieldset>
      <fieldset>
        <legend>Details <small class="muted">(optional)</small></legend>
        <label class="row">Acquired <input type="text" name="date" value="${text('date')}" placeholder="2024-05-12, 2024-05 or 2024" pattern="\\d{4}(-\\d{2}(-\\d{2})?)?"></label>
        <label class="row">Where <input type="text" name="place" value="${text('place')}" placeholder="Giulești, club shop"></label>
        <label class="row">Price <input type="text" name="price" value="${text('price')}" placeholder="50 RON"></label>
        <label class="row">Condition <input type="text" name="condition" value="${text('condition')}" placeholder="good"></label>
        <label>Notes <textarea name="notes" rows="3">${text('notes')}</textarea></label>
      </fieldset>
      <fieldset>
        <legend>The game <small class="muted">(optional, if you got it at a match; the date above is then the match date)</small></legend>
        <label class="row">Opponent <input type="text" name="opponent" value="${text('opponent')}" placeholder="Dinamo București"></label>
        <label class="row">Competition <input type="text" name="competition" value="${text('competition')}" placeholder="Liga I"></label>
        <label class="row">Score <input type="text" name="score" value="${text('score')}" placeholder="2-1"></label>
      </fieldset>
      <p>
        <button type="submit" class="primary">${existing ? 'Save changes' : 'Add scarf'}</button>
        <span id="editor-status" role="status"></span>
      </p>
      ${existing &&
      html`<details class="danger-zone">
        <summary>Delete this scarf</summary>
        <p>This removes the scarf${existing.photos?.length ? html` and its ${existing.photos.length} photo${existing.photos.length === 1 ? '' : 's'}` : ''}
          from the repository. Git keeps the history, so it can be restored from there.</p>
        <button type="button" id="delete-scarf" class="danger">Delete this scarf</button>
      </details>`}
    </form>
  `;
}

/**
 * The two ways to add photos, built as labels around hidden file inputs so a tap opens the picker natively (no script
 * has to call click(), which is the most dependable way on phones). "Take photo" asks for the rear camera with
 * capture="environment" and is shown only on touch screens, where it opens the camera app; on a desktop the attribute
 * is ignored anyway. "Choose photos" opens the library and takes several at once. Everything picked is collected in a
 * list (see addPendingPhotos), so several shots can go into one scarf.
 */
function photoPicker(title: string): Html {
  return html`<div class="photo-picker">
    <span>${title}</span>
    <label class="button camera-only">Take photo
      <input type="file" accept="image/*" capture="environment" data-photo-source="camera" class="visually-hidden"></label>
    <label class="button">Choose photos
      <input type="file" accept="image/*" multiple data-photo-source="library" class="visually-hidden"></label>
  </div>
  <div class="photos" id="photo-preview"></div>
  <p class="muted" id="photo-count" aria-live="polite"></p>`;
}

const photoThumbUrl = (path: string) => `${import.meta.env.BASE_URL}photos/${thumbOf(path)}`;

export function readScarfForm(form: HTMLFormElement): { input: ScarfInput; files: File[]; removed: string[]; order: string[]; club: string } {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '');
  return {
    input: {
      status: text('status'),
      type: text('type'),
      date: text('date'),
      place: text('place'),
      opponent: text('opponent'),
      competition: text('competition'),
      score: text('score'),
      price: text('price'),
      condition: text('condition'),
      notes: text('notes'),
    },
    files: pendingPhotos(form),
    removed: data.getAll('remove').map(String),
    // The existing photos in the order they are on screen (the order buttons move the elements).
    order: data.getAll('photo').map(String),
    // The club the scarf should be at: its own club unless one was picked; empty in the add form, which has no such field.
    club: text('club'),
  };
}

/** The photos picked or taken so far, per form. A new form (every page render) starts empty. */
const pending = new WeakMap<HTMLFormElement, File[]>();

export const pendingPhotos = (form: HTMLFormElement): File[] => pending.get(form) ?? [];

/** Same file twice (picked again from the library) counts once; a name alone is not enough, phones reuse "image.jpg". */
const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** `current` plus the files of `added` that are not already in it, in the order they were picked. */
export function mergePhotos(current: File[], added: File[]): File[] {
  const merged = [...current];
  for (const f of added) if (!merged.some((m) => sameFile(m, f))) merged.push(f);
  return merged;
}

export function addPendingPhotos(form: HTMLFormElement, files: File[]): void {
  pending.set(form, mergePhotos(pendingPhotos(form), files));
  showPendingPhotos(form);
}

export function discardPendingPhoto(form: HTMLFormElement, index: number): void {
  pending.set(form, pendingPhotos(form).filter((_, i) => i !== index));
  showPendingPhotos(form);
}

/** Thumbnails of the photos waiting to be saved, each with a Discard button. */
function showPendingPhotos(form: HTMLFormElement): void {
  const box = form.querySelector<HTMLElement>('#photo-preview');
  const count = form.querySelector<HTMLElement>('#photo-count');
  if (!box || !count) return;
  releasePreviews(box);
  const files = pendingPhotos(form);
  box.replaceChildren(
    ...files.map((file, i) => {
      const figure = document.createElement('figure');
      figure.className = 'photo-edit';
      const img = Object.assign(document.createElement('img'), { alt: `New photo ${i + 1}`, src: URL.createObjectURL(file) });
      img.dataset.objectUrl = img.src;
      const drop = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Discard' });
      drop.dataset.photoDrop = String(i);
      figure.append(img, drop);
      return figure;
    }),
  );
  count.textContent = files.length === 0 ? '' : `${files.length} new photo${files.length === 1 ? '' : 's'} will be added when you save.`;
}

/** Frees the memory behind preview thumbnails (an object URL keeps its file alive until it is revoked). */
export function releasePreviews(root: ParentNode): void {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-object-url]')) URL.revokeObjectURL(img.dataset.objectUrl!);
}

/** Decodes an image, applies its EXIF rotation and re-encodes it as JPEG (which drops all metadata). */
export async function resizeToJpeg(file: Blob, max: number, quality: number): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('The browser could not encode the photo');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Photo paths for a new scarf, relative to assets/photos: "fc-rapid-1/1.jpg", "fc-rapid-1/2.jpg". */
export const photoPaths = (id: string, count: number) => Array.from({ length: count }, (_, i) => `${id}/${i + 1}.jpg`);

/** Appends a scarf to the text of scarves.json, formatted like the pipeline writes JSON. */
export function appendScarf(text: string, scarf: Scarf): string {
  const scarves = (text.trim() ? JSON.parse(text) : []) as Scarf[];
  return JSON.stringify([...scarves, scarf], null, 2) + '\n';
}

/** The id the new scarf gets, given scarves.json at the branch head. */
export function scarfIdFor(club: Pick<CatalogClub, 'name'>, scarvesText: string): string {
  return nextScarfId(club, (scarvesText.trim() ? JSON.parse(scarvesText) : []) as Scarf[]);
}

/** Applies the edit form to the text of scarves.json at the branch head; the other scarves are left as they are. */
export function applyScarfEdit(text: string, id: string, input: ScarfInput, photos: PhotoEdit, clubQid?: string): ScarfEdit & { text: string } {
  const result = editScarf((text.trim() ? JSON.parse(text) : []) as Scarf[], id, input, photos, clubQid);
  return { ...result, text: JSON.stringify(result.scarves, null, 2) + '\n' };
}

/** Takes one scarf out of the text of scarves.json at the branch head; the result lists its photos so they can be deleted too. */
export function applyScarfDelete(text: string, id: string): ScarfRemoval & { text: string } {
  const result = removeScarf((text.trim() ? JSON.parse(text) : []) as Scarf[], id);
  return { ...result, text: JSON.stringify(result.scarves, null, 2) + '\n' };
}
