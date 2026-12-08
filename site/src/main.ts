import './style.css';
import type { Scarf } from '../../pipeline/lib/types.ts';
import { associationClubs, FILTERS, findScarf, loadStore, owned, replacePacks, type Filter, type Pack, type Store, type WallFilter } from './data.ts';
import { html } from './html.ts';
import { href, parseRoute, type Route } from './router.ts';
import { buildSearch } from './search.ts';
import { collectEdit, editorView, mountEditor } from './editor.ts';
import { checkAccess, commitFiles, createBlob, DEFAULT_REPO, GitHubError, loadConfig, saveConfig, updateFile, type GitHubConfig } from './github.ts';
import { checkScarfInput, editScarf, makeScarf, PHOTO_SIZE, THUMB_SIZE, thumbOf } from '../../pipeline/lib/scarves.ts';
import { addPendingPhotos, appendScarf, applyScarfDelete, applyScarfEdit, discardPendingPhoto, photoPaths, PHOTOS_DIR, readScarfForm, releasePreviews, resizeToJpeg, scarfFormView, scarfIdFor, SCARVES_PATH } from './scarf-form.ts';
import { applyEdit, OVERRIDES_PATH, type Edit } from './overrides.ts';
import { addPack, PACKS_PATH, setMembership, slugify } from './packs-edit.ts';
import { addToList, candidatesView, lookupClubs, OTHER_CLUBS_PATH } from './other-clubs-edit.ts';
import {
  addClubPageView,
  associationView,
  clubView,
  editView,
  homeView,
  leagueView,
  mapView,
  notFoundView,
  searchView,
  settingsView,
  packsView,
  packView,
  progressMapView,
  statsView,
  wallView,
} from './views.ts';

const app = document.querySelector<HTMLElement>('#app')!;
const searchInput = document.querySelector<HTMLInputElement>('#search')!;

let disposeMap: (() => void) | undefined;
let onlyOwned = false;
const wall: WallFilter = { country: '', colour: '', pack: '' };
let filter: Filter = readFilter();
let notice = '';

// The list filter is a per-browser convenience; storage can be unavailable (private mode), so never rely on it.
function readFilter(): Filter {
  try {
    const f = localStorage.getItem('filter') as Filter | null;
    return f && FILTERS.includes(f) ? f : 'all';
  } catch {
    return 'all';
  }
}

async function main() {
  let store: Store;
  try {
    store = await loadStore();
  } catch (e) {
    app.innerHTML = html`<p>Could not load the catalogue: ${e instanceof Error ? e.message : String(e)}</p>`.value;
    return;
  }
  const search = buildSearch(store);

  const render = () => {
    const route = parseRoute(location.hash);
    disposeMap?.();
    disposeMap = undefined;
    releasePreviews(app);
    if (route.view !== 'search') searchInput.value = '';
    app.innerHTML = (notice ? html`<p class="notice" role="status">${notice}</p>` : html``).value + view(store, route, search).value;
    const editor = app.querySelector<HTMLFormElement>('#editor');
    if (editor) mountEditor(editor);
    const heading = route.view === 'home' ? '' : app.querySelector('h1')?.textContent?.trim();
    document.title = heading ? `${heading} · My Scarves` : 'My Scarves';
    void mountMaps(store, route);
    if (route.view !== 'search') window.scrollTo(0, 0);
  };

  // Typing updates the results in place; replace() keeps one history entry per search.
  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim();
    location.replace(q ? href.search(q) : href.home());
  });
  document.querySelector('#search-form')!.addEventListener('submit', (e) => e.preventDefault());
  app.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-filter]');
    if (!button) return;
    filter = button.dataset.filter as Filter;
    try {
      localStorage.setItem('filter', filter);
    } catch {
      // ignore
    }
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  });
  app.addEventListener('submit', (e) => {
    const form = e.target as HTMLFormElement;
    if (form.id === 'editor') {
      e.preventDefault();
      void saveEdit(store, form);
    } else if (form.id === 'scarf-form') {
      e.preventDefault();
      void saveScarf(store, form);
    } else if (form.id === 'scarf-edit-form') {
      e.preventDefault();
      void saveScarfEdit(store, form);
    } else if (form.id === 'packs-form') {
      e.preventDefault();
      void savePackMembership(store, form).then((ok) => ok && render());
    } else if (form.id === 'new-pack-form') {
      e.preventDefault();
      void saveNewPack(store, form);
    } else if (form.id === 'club-lookup-form') {
      e.preventDefault();
      void findClub(form);
    } else if (form.id === 'token-form') {
      e.preventDefault();
      void saveToken(form).then((ok) => ok && render());
    }
  });
  app.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id !== 'forget-token') return;
    saveConfig(undefined);
    render();
    status('Token removed from this browser.');
  });
  app.addEventListener('click', (e) => {
    const add = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-add-club]');
    if (add) void saveOtherClub(store, add);
  });
  app.addEventListener('click', (e) => {
    const drop = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-photo-drop]');
    if (drop?.form) discardPendingPhoto(drop.form, Number(drop.dataset.photoDrop));
    scarfEditClick(store, e.target as HTMLElement);
  });
  // A message like "Nothing changed." is about the form as it was; clear it as soon as the form changes.
  app.addEventListener('input', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('#scarf-edit-form')) status('');
    if (target.id === 'move-search') showClubResults(store, search, (target as HTMLInputElement).value);
  });
  // Enter in the club search must not submit the whole edit form.
  app.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).id === 'move-search' && e.key === 'Enter') e.preventDefault();
  });
  app.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement;
    if (target.dataset.photoSource !== undefined && target.form) {
      // Collect what was picked or taken, then empty the input so the same file can be chosen again.
      addPendingPhotos(target.form, [...(target.files ?? [])]);
      target.value = '';
    }
    if (target.id === 'wall-country' || target.id === 'wall-colour' || target.id === 'wall-pack') {
      if (target.id === 'wall-country') wall.country = target.value;
      else if (target.id === 'wall-pack') wall.pack = target.value;
      else wall.colour = target.value as WallFilter['colour'];
      render();
    }
    if (target.id === 'only-owned') {
      onlyOwned = (e.target as HTMLInputElement).checked;
      render();
    }
  });

  // A logo that fails to load (e.g. UEFA moved it) falls back to data-fallback, or disappears.
  app.addEventListener(
    'error',
    (e) => {
      const img = e.target as HTMLImageElement;
      if (!(img instanceof HTMLImageElement) || !img.classList.contains('logo')) return;
      const fallback = img.dataset.fallback;
      if (fallback && img.src !== new URL(fallback, location.href).href) img.src = fallback;
      else img.remove();
    },
    true,
  );

  // A notice (e.g. "Saved") is shown on the next page, then cleared.
  window.addEventListener('hashchange', () => {
    render();
    notice = '';
  });
  render();
}

function view(store: Store, route: Route, search: (q: string) => ReturnType<ReturnType<typeof buildSearch>>) {
  switch (route.view) {
    case 'home':
      return homeView(store);
    case 'association':
      return associationView(store, route.code, filter, !!loadConfig());
    case 'addClub':
      return addClubPageView(store, route.code, !!loadConfig());
    case 'league':
      return leagueView(store, route.qid, filter);
    case 'club':
      return clubView(store, route.qid, !!loadConfig());
    case 'edit':
      return editView(store, route.qid, (c) => editorView(c), !!loadConfig());
    case 'addScarf':
      return editView(store, route.qid, scarfFormView, !!loadConfig(), 'Add a scarf');
    case 'editScarf': {
      const found = findScarf(store, route.id);
      return found ? editView(store, found.club.qid, (c) => scarfFormView(c, found.scarf), !!loadConfig(), 'Edit scarf') : notFoundView();
    }
    case 'settings':
      return settingsView(loadConfig(), { repo: DEFAULT_REPO });
    case 'map':
      return route.mode === 'countries' ? progressMapView(store) : mapView(store, onlyOwned);
    case 'stats':
      return statsView(store);
    case 'wall':
      return wallView(store, wall);
    case 'packs':
      return packsView(store, !!loadConfig());
    case 'pack':
      return packView(store, route.id);
    case 'search':
      return searchView(store, route.query, search(route.query));
    case 'notFound':
      return notFoundView();
  }
}

const status = (text: string) => {
  const el = app.querySelector('#editor-status, #settings-status');
  if (el) el.textContent = text;
};

async function saveToken(form: HTMLFormElement): Promise<boolean> {
  const data = new FormData(form);
  const config = { token: String(data.get('token')).trim(), repo: String(data.get('repo')).trim(), branch: 'main' };
  status('Checking…');
  try {
    const repo = await checkAccess(config);
    saveConfig(config);
    notice = `Saved. Club pages now have Edit and Add a scarf links; changes are committed to ${repo}.`;
    return true;
  } catch (e) {
    // Keep the form as typed; only report.
    status(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

/** Commits the edit, then shows the club page updated right away (the deployed data follows about a minute later). */
async function saveEdit(store: Store, form: HTMLFormElement): Promise<void> {
  const config = loadConfig();
  const club = store.club.get(form.dataset.qid!);
  if (!config || !club) return;
  const { edit, summary } = collectEdit(form, club);
  if (summary.length === 0) {
    status('Nothing changed.');
    return;
  }
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  button.disabled = true;
  status('Saving…');
  try {
    const saved = await updateFile(config, OVERRIDES_PATH, (text) => applyEdit(text, edit), `Edit ${club.name} (${club.qid}): ${summary.join(', ')}`);
    applyLocally(store, club.qid, edit);
    notice = saved ? 'Saved. The site rebuilds in about a minute; reload then to see everything.' : 'Already saved, nothing to commit.';
    location.hash = href.club(club.qid);
  } catch (e) {
    // Keep the form as edited so nothing is lost; only report.
    button.disabled = false;
    status(
      e instanceof GitHubError && e.status === 401
        ? 'GitHub rejected the token (expired or revoked). Set a new one in Settings.'
        : `Not saved: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

/**
 * Resizes each photo (full size plus thumbnail) in the browser and uploads both as blobs. Blobs don't depend on the
 * scarf id, so they are uploaded once even if the commit that uses them has to be retried.
 */
async function uploadPhotos(config: GitHubConfig, files: File[]): Promise<{ full: string; thumb: string }[]> {
  const blobs: { full: string; thumb: string }[] = [];
  for (const [i, file] of files.entries()) {
    status(`Resizing and uploading photo ${i + 1} of ${files.length}…`);
    let full: Uint8Array, thumb: Uint8Array;
    try {
      [full, thumb] = [await resizeToJpeg(file, PHOTO_SIZE, 0.82), await resizeToJpeg(file, THUMB_SIZE, 0.75)];
    } catch {
      throw new Error(`this browser cannot read ${file.name}; save it as JPEG or PNG and try again`);
    }
    blobs.push({ full: await createBlob(config, full), thumb: await createBlob(config, thumb) });
  }
  return blobs;
}

/** Resizes the photos, then commits them with the new scarves.json entry in one commit. */
async function saveScarf(store: Store, form: HTMLFormElement): Promise<void> {
  const config = loadConfig();
  const club = store.club.get(form.dataset.qid!);
  if (!config || !club) return;
  const { input, files } = readScarfForm(form);
  const invalid = checkScarfInput(input);
  if (invalid) {
    status(invalid);
    return;
  }
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  button.disabled = true;
  try {
    const blobs = await uploadPhotos(config, files);
    status('Saving…');
    let scarf: Scarf | undefined;
    await commitFiles(config, `Add scarf: ${club.name} (${club.qid}), ${input.status || 'owned'}`, async (read) => {
      const text = await read(SCARVES_PATH);
      const id = scarfIdFor(club, text);
      const paths = photoPaths(id, blobs.length);
      scarf = makeScarf(id, club.qid, input, paths);
      return [
        ...paths.flatMap((p, i) => [
          { path: `${PHOTOS_DIR}/${p}`, blobSha: blobs[i]!.full },
          { path: `${PHOTOS_DIR}/${thumbOf(p)}`, blobSha: blobs[i]!.thumb },
        ]),
        { path: SCARVES_PATH, text: appendScarf(text, scarf) },
      ];
    });
    // Shown right away without photos: those are served only after the redeploy.
    if (scarf) club.scarves.push({ ...scarf, photos: undefined });
    notice = `Added. The site rebuilds in a couple of minutes; reload then to see ${files.length ? 'the photos' : 'it everywhere'}.`;
    location.hash = href.club(club.qid);
  } catch (e) {
    button.disabled = false;
    status(
      e instanceof GitHubError && e.status === 401
        ? 'GitHub rejected the token (expired or revoked). Set a new one in Settings.'
        : `Not saved: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

/**
 * Commits a change to packs.json and mirrors it in the loaded catalogue. The change runs on the latest
 * file from GitHub (and again if another commit lands first), so edits made elsewhere are kept.
 */
async function savePacks(store: Store, form: HTMLFormElement, change: (text: string) => string, message: string): Promise<boolean> {
  const config = loadConfig();
  if (!config) return false;
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  button.disabled = true;
  status('Saving…');
  try {
    let latest = '';
    const saved = await updateFile(config, PACKS_PATH, (text) => (latest = change(text)), message);
    replacePacks(store, latest.trim() ? (JSON.parse(latest) as Pack[]) : []);
    notice = saved ? 'Saved. The site rebuilds in about a minute.' : 'Already saved, nothing to commit.';
    return true;
  } catch (e) {
    button.disabled = false;
    status(
      e instanceof GitHubError && e.status === 401
        ? 'GitHub rejected the token (expired or revoked). Set a new one in Settings.'
        : `Not saved: ${e instanceof Error ? e.message : String(e)}`,
    );
    return false;
  }
}

async function savePackMembership(store: Store, form: HTMLFormElement): Promise<boolean> {
  const club = store.club.get(form.dataset.qid!);
  if (!club) return false;
  const data = new FormData(form);
  const ids = data.getAll('pack').map(String);
  const shown = data.getAll('shown').map(String);
  const newName = String(data.get('newPack') ?? '').trim();
  const newId = newName && slugify(newName);
  if (newName && !newId) {
    status('Not saved: the new pack name needs at least one letter or digit.');
    return false;
  }
  return savePacks(
    store,
    form,
    (text) => setMembership(newId ? addPack(text, { id: newId, name: newName }, club.qid) : text, club.qid, ids, shown),
    `Packs of ${club.name} (${club.qid})${newName ? `, new pack: ${newName}` : ''}`,
  );
}

/** Looks the name up on Wikidata and shows the club (or clubs) to confirm; nothing is saved yet. */
async function findClub(form: HTMLFormElement): Promise<void> {
  const name = String(new FormData(form).get('name') ?? '').trim();
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const out = app.querySelector<HTMLElement>('#club-candidates')!;
  button.disabled = true;
  status('Looking it up…');
  out.innerHTML = '';
  try {
    const pick = await lookupClubs(name, form.dataset.country || undefined);
    out.innerHTML = candidatesView(pick, name).value;
    status('');
  } catch (e) {
    status(`Lookup failed: ${e instanceof Error ? e.message : String(e)}. Wikidata may be busy; try again in a minute.`);
  } finally {
    button.disabled = false;
  }
}

/** Commits the chosen club to data/manual/other-clubs.json; a workflow then fetches its details. */
async function saveOtherClub(store: Store, button: HTMLButtonElement): Promise<void> {
  const config = loadConfig();
  const form = app.querySelector<HTMLFormElement>('#club-lookup-form');
  if (!config || !form) return;
  const data = new FormData(form);
  const note = String(data.get('note') ?? '').trim();
  const entry = { qid: button.dataset.addClub!, name: button.dataset.label!, association: form.dataset.code!, ...(note ? { note } : {}) };
  app.querySelectorAll<HTMLButtonElement>('button[data-add-club]').forEach((b) => (b.disabled = true));
  status('Saving…');
  try {
    const saved = await updateFile(config, OTHER_CLUBS_PATH, (text) => addToList(text, entry, store.catalog.associations), `Add other club: ${entry.name} (${entry.qid}), ${entry.association}`);
    notice = saved
      ? `Saved: ${entry.name}. The site rebuilds in about a minute and shows the club as pending; its details arrive in a data pull request.`
      : `${entry.name} is already on the list.`;
    location.hash = href.association(entry.association);
  } catch (e) {
    app.querySelectorAll<HTMLButtonElement>('button[data-add-club]').forEach((b) => (b.disabled = false));
    status(
      e instanceof GitHubError && e.status === 401
        ? 'GitHub rejected the token (expired or revoked). Set a new one in Settings.'
        : `Not saved: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

async function saveNewPack(store: Store, form: HTMLFormElement): Promise<void> {
  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const id = String(data.get('slug') ?? '').trim() || slugify(name);
  const description = String(data.get('description') ?? '');
  if (await savePacks(store, form, (text) => addPack(text, { id, name, description }), `New pack: ${name}`)) location.hash = href.pack(id);
}

/**
 * Saves the edit form: the fields, new photos (uploaded first) and photos ticked for removal, in one commit. The change
 * is applied to scarves.json as it is at the branch head, so edits made elsewhere in the meantime are kept.
 */
async function saveScarfEdit(store: Store, form: HTMLFormElement): Promise<void> {
  const config = loadConfig();
  const found = findScarf(store, form.dataset.scarf!);
  if (!config || !found) return;
  const { club, scarf: before } = found;
  const { input, files, removed, order, club: clubQid } = readScarfForm(form);
  const invalid = checkScarfInput(input);
  if (invalid) {
    status(invalid);
    return;
  }
  const target = store.club.get(clubQid || club.qid);
  if (!target) {
    status('That club is not in the catalogue.');
    return;
  }
  if (!editScarf([before], before.id, input, { remove: removed, add: files.length, order }, target.qid).changed) {
    status('Nothing changed.');
    return;
  }
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  button.disabled = true;
  try {
    const blobs = await uploadPhotos(config, files);
    status('Saving…');
    let saved: ReturnType<typeof applyScarfEdit> | undefined;
    const message = target === club ? `Edit scarf: ${club.name} (${before.id})` : `Move scarf ${before.id}: ${club.name} to ${target.name}`;
    await commitFiles(config, message, async (read) => {
      saved = applyScarfEdit(await read(SCARVES_PATH), before.id, input, { remove: removed, add: blobs.length, order }, target.qid);
      return [
        ...saved.added.flatMap((p, i) => [
          { path: `${PHOTOS_DIR}/${p}`, blobSha: blobs[i]!.full },
          { path: `${PHOTOS_DIR}/${thumbOf(p)}`, blobSha: blobs[i]!.thumb },
        ]),
        ...saved.removed.flatMap((p) => [
          { path: `${PHOTOS_DIR}/${p}`, remove: true as const },
          { path: `${PHOTOS_DIR}/${thumbOf(p)}`, remove: true as const },
        ]),
        { path: SCARVES_PATH, text: saved.text },
      ];
    });
    // Shown right away; new photos are served only after the redeploy, so they are left out until then.
    if (saved) {
      const shown = (saved.scarf.photos ?? []).filter((p) => !saved!.added.includes(p));
      const now = { ...saved.scarf, photos: shown.length ? shown : undefined };
      club.scarves = club.scarves.filter((s) => s.id !== before.id);
      if (target === club) club.scarves.push(now);
      else target.scarves.push(now);
    }
    notice =
      target === club
        ? `Saved. The site rebuilds in a couple of minutes${files.length ? '; reload then to see the new photos' : ''}.`
        : `Moved to ${target.name}. The site rebuilds in a couple of minutes.`;
    location.hash = href.club(target.qid);
  } catch (e) {
    button.disabled = false;
    status(
      e instanceof GitHubError && e.status === 401
        ? 'GitHub rejected the token (expired or revoked). Set a new one in Settings.'
        : `Not saved: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

/** Deletes the scarf and its photo files in one commit, using the scarf as it is at the branch head. */
async function deleteScarf(store: Store, form: HTMLFormElement, button: HTMLButtonElement): Promise<void> {
  const config = loadConfig();
  const found = findScarf(store, form.dataset.scarf!);
  if (!config || !found) return;
  const { club, scarf } = found;
  button.disabled = true;
  status('Deleting…');
  try {
    await commitFiles(config, `Delete scarf: ${club.name} (${scarf.id})`, async (read) => {
      const gone = applyScarfDelete(await read(SCARVES_PATH), scarf.id);
      return [
        ...gone.photos.flatMap((p) => [
          { path: `${PHOTOS_DIR}/${p}`, remove: true as const },
          { path: `${PHOTOS_DIR}/${thumbOf(p)}`, remove: true as const },
        ]),
        { path: SCARVES_PATH, text: gone.text },
      ];
    });
    club.scarves = club.scarves.filter((s) => s.id !== scarf.id);
    notice = 'Scarf deleted. The site rebuilds in a couple of minutes.';
    location.hash = href.club(club.qid);
  } catch (e) {
    button.disabled = false;
    status(
      e instanceof GitHubError && e.status === 401
        ? 'GitHub rejected the token (expired or revoked). Set a new one in Settings.'
        : `Not deleted: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

/** The little interactions of the edit form: photo order, picking another club, and the delete button. */
function scarfEditClick(store: Store, target: HTMLElement): void {
  const form = target.closest<HTMLFormElement>('#scarf-edit-form');
  const button = target.closest<HTMLButtonElement>('button');
  if (!form || !button) return;
  const move = button.dataset.photoMove;
  if (move) {
    const figure = button.closest('figure')!;
    if (move === '-1') figure.previousElementSibling?.before(figure);
    else figure.nextElementSibling?.after(figure);
    status('');
  } else if (button.dataset.moveTo) {
    const picked = store.club.get(button.dataset.moveTo);
    if (picked) setTargetClub(store, form, picked.qid, picked.name);
  } else if (button.id === 'club-move-reset') {
    const box = form.querySelector<HTMLElement>('#club-move')!;
    setTargetClub(store, form, box.dataset.qid!, box.dataset.name!);
  } else if (button.id === 'delete-scarf') {
    void deleteScarf(store, form, button);
  }
}

/** Remembers which club the scarf is to be at; the form sends it as the hidden "club" field. */
function setTargetClub(store: Store, form: HTMLFormElement, qid: string, name: string): void {
  const box = form.querySelector<HTMLElement>('#club-move')!;
  const moved = qid !== box.dataset.qid;
  form.querySelector<HTMLInputElement>('input[name=club]')!.value = qid;
  const country = store.association.get(store.club.get(qid)?.association ?? '')?.name;
  form.querySelector('#club-current')!.textContent = moved ? `${name}${country ? ` (${country})` : ''}, moved from ${box.dataset.name}` : name;
  form.querySelector<HTMLElement>('#club-move-reset')!.hidden = !moved;
  form.querySelector('#move-results')!.replaceChildren();
  form.querySelector<HTMLInputElement>('#move-search')!.value = '';
  status('');
}

/** Up to eight clubs matching what was typed in the "move to another club" box. */
function showClubResults(store: Store, search: ReturnType<typeof buildSearch>, query: string): void {
  const list = app.querySelector<HTMLElement>('#move-results');
  if (!list) return;
  list.innerHTML = search(query)
    .slice(0, 8)
    .map(
      (c) => html`<li><button type="button" data-move-to="${c.qid}">${c.name}
        <span class="muted">${store.league.get(c.league)?.name ?? ''} · ${store.association.get(c.association)?.name ?? ''}</span></button></li>`.value,
    )
    .join('');
}

/** Mirrors a saved edit in the loaded catalogue, so the page reflects it before the redeploy. */
function applyLocally(store: Store, qid: string, edit: Edit): void {
  const club = store.club.get(qid);
  if (!club) return;
  const set = edit[qid]?.set ?? {};
  if (Array.isArray(set.stadiumIds)) {
    const ids = set.stadiumIds as string[];
    club.venues = ids.flatMap((id) => club.venues.filter((v) => v.qid === id));
    if (club.venues[0]) club.stadium = club.venues[0];
  }
  for (const key of ['colors', 'logoSource', 'uefaId', 'fanshop', 'blurb'] as const) {
    if (key in set) (club as unknown as Record<string, unknown>)[key] = set[key];
  }
  const stadium = club.stadium;
  const address = stadium ? edit[stadium.qid]?.set?.address : undefined;
  if (stadium && address) stadium.address = address as { text: string };
}

/** Leaflet is loaded only when a page shows a map (a separate chunk, like lazy class loading). */
async function mountMaps(store: Store, route: Route) {
  const big = app.querySelector<HTMLElement>('#map');
  const small = app.querySelector<HTMLElement>('#club-map');
  const progress = app.querySelector<HTMLElement>('#progress-map');
  if (!big && !small && !progress) return;
  const { drawMap, drawProgressMap } = await import('./map.ts');
  if (progress) {
    const byCode = new Map(
      store.catalog.associations.map((a) => {
        const clubs = associationClubs(store, a.code);
        return [a.code, { name: a.name, owned: clubs.filter(owned).length, total: clubs.length }] as const;
      }),
    );
    const map = await drawProgressMap(progress, byCode);
    // The outlines are fetched first; if I navigated away meanwhile, drop the map instead of keeping it alive.
    if (progress.isConnected) disposeMap = () => map.remove();
    else map.remove();
  } else if (big) {
    const clubs = onlyOwned ? store.catalog.clubs.filter((c) => c.scarves.some((s) => s.status === 'owned')) : store.catalog.clubs;
    const map = drawMap(big, clubs);
    disposeMap = () => map.remove();
  } else if (small && route.view === 'club') {
    const club = store.club.get(route.qid);
    if (club) {
      const map = drawMap(small, [club], { zoom: 15 });
      disposeMap = () => map.remove();
    }
  }
}

void main();
