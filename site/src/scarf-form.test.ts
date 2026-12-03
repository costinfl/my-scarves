import { describe, expect, it } from 'vitest';
import { appendScarf, applyScarfDelete, applyScarfEdit, mergePhotos, photoPaths, scarfIdFor } from './scarf-form.ts';

describe('scarf form helpers', () => {
  it('appends to scarves.json, starting from a missing file', () => {
    const first = appendScarf('', { id: 'a-1', clubQid: 'Q1', status: 'owned' });
    expect(first).toBe('[\n  {\n    "id": "a-1",\n    "clubQid": "Q1",\n    "status": "owned"\n  }\n]\n');
    expect(JSON.parse(appendScarf(first, { id: 'a-2', clubQid: 'Q1', status: 'wishlist' })).map((s: { id: string }) => s.id)).toEqual(['a-1', 'a-2']);
  });

  it('numbers ids and photo paths after the existing scarves', () => {
    const text = JSON.stringify([{ id: 'fc-rapid-bucuresti-1', clubQid: 'Q245162', status: 'owned' }]);
    expect(scarfIdFor({ name: 'FC Rapid București' }, text)).toBe('fc-rapid-bucuresti-2');
    expect(photoPaths('x-1', 2)).toEqual(['x-1/1.jpg', 'x-1/2.jpg']);
  });
});

describe('applyScarfEdit', () => {
  const file = (scarves: object[]) => JSON.stringify(scarves, null, 2) + '\n';
  const a = { id: 'a-1', clubQid: 'Q1', status: 'wishlist', photos: ['a-1/1.jpg'] };
  const b = { id: 'b-1', clubQid: 'Q2', status: 'owned' };

  it('rewrites only the edited scarf and formats the file like the pipeline does', () => {
    const r = applyScarfEdit(file([a, b]), 'a-1', { status: 'owned', place: 'Giulești' }, { remove: ['a-1/1.jpg'], add: 1 });
    expect(JSON.parse(r.text)).toEqual([{ id: 'a-1', clubQid: 'Q1', status: 'owned', acquired: { place: 'Giulești' }, photos: ['a-1/2.jpg'] }, b]);
    expect(r.text.endsWith('}\n]\n')).toBe(true);
    expect([r.added, r.removed]).toEqual([['a-1/2.jpg'], ['a-1/1.jpg']]);
  });

  it('moves a scarf to another club and puts its photos in the wanted order', () => {
    const two = { id: 'a-2', clubQid: 'Q1', status: 'owned', photos: ['a-2/1.jpg', 'a-2/2.jpg'] };
    const r = applyScarfEdit(file([a, two]), 'a-2', { status: 'owned' }, { remove: [], add: 0, order: ['a-2/2.jpg', 'a-2/1.jpg'] }, 'Q9');
    expect(JSON.parse(r.text)[1]).toEqual({ id: 'a-2', clubQid: 'Q9', status: 'owned', photos: ['a-2/2.jpg', 'a-2/1.jpg'] });
  });

  it('says nothing changed for an edit that matches the stored scarf, and refuses a scarf that is gone', () => {
    expect(applyScarfEdit(file([a]), 'a-1', { status: 'wishlist' }, { remove: [], add: 0 }).changed).toBe(false);
    expect(() => applyScarfEdit(file([b]), 'a-1', { status: 'owned' }, { remove: [], add: 0 })).toThrow(/no longer in scarves.json/);
    expect(() => applyScarfEdit('', 'a-1', { status: 'owned' }, { remove: [], add: 0 })).toThrow(/no longer in scarves.json/);
  });
});

describe('applyScarfDelete', () => {
  const file = (scarves: object[]) => JSON.stringify(scarves, null, 2) + '\n';
  const a = { id: 'a-1', clubQid: 'Q1', status: 'owned', photos: ['a-1/1.jpg', 'a-1/2.jpg'] };
  const b = { id: 'b-1', clubQid: 'Q2', status: 'wishlist' };

  it('takes out one scarf, lists its photos, and leaves a well-formed file when the last one goes', () => {
    const r = applyScarfDelete(file([a, b]), 'a-1');
    expect(JSON.parse(r.text)).toEqual([b]);
    expect(r.photos).toEqual(['a-1/1.jpg', 'a-1/2.jpg']);
    expect(applyScarfDelete(file([b]), 'b-1').text).toBe('[]\n');
  });

  it('refuses a scarf that is not there', () => {
    expect(() => applyScarfDelete(file([b]), 'a-1')).toThrow(/no longer in scarves.json/);
    expect(() => applyScarfDelete('', 'a-1')).toThrow(/no longer in scarves.json/);
  });
});

describe('mergePhotos', () => {
  const photo = (name: string, bytes: number, modified: number) => new File([new Uint8Array(bytes)], name, { lastModified: modified });

  it('collects shots in the order they were taken', () => {
    const a = photo('image.jpg', 10, 1);
    const b = photo('image.jpg', 20, 2);
    const c = photo('IMG_1.jpg', 30, 3);
    expect(mergePhotos(mergePhotos([], [a]), [b, c])).toEqual([a, b, c]);
  });

  it('counts the same file picked twice once, but not two different shots that share the name "image.jpg"', () => {
    const a = photo('image.jpg', 10, 1);
    const sameAgain = photo('image.jpg', 10, 1);
    const otherShot = photo('image.jpg', 12, 5);
    expect(mergePhotos([a], [sameAgain, otherShot])).toEqual([a, otherShot]);
    expect(mergePhotos([a], [sameAgain])).toHaveLength(1);
  });

  it('does not change the list it was given', () => {
    const current = [photo('a.jpg', 1, 1)];
    mergePhotos(current, [photo('b.jpg', 2, 2)]);
    expect(current).toHaveLength(1);
  });
});
