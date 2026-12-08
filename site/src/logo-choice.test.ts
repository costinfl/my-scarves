import { describe, expect, it } from 'vitest';
import { logoChoice } from './views.ts';
import type { CatalogClub } from './data.ts';

const club = (extra: Partial<CatalogClub>) => ({ qid: 'Q1', name: 'X', ...extra }) as CatalogClub;
const commons = { file: 'x.svg' } as CatalogClub['logo'];

describe('logoChoice', () => {
  it('prefers an address I gave over the automatic UEFA badge and Commons file', () => {
    expect(club({ logoUrl: 'https://a.example/l.png', uefaId: '1', logo: commons })).toSatisfy((c: CatalogClub) => logoChoice(c) === 'url');
  });
  it('lets an explicit choice in the editor win over the address', () => {
    expect(logoChoice(club({ logoUrl: 'https://a.example/l.png', logoSource: 'none' }))).toBe('none');
    expect(logoChoice(club({ logoUrl: 'https://a.example/l.png', logoSource: 'uefa', uefaId: '1' }))).toBe('uefa');
    expect(logoChoice(club({ logoUrl: 'https://a.example/l.png', logoSource: 'commons', logo: commons }))).toBe('commons');
  });
  it('falls back to UEFA, then Commons, then none', () => {
    expect(logoChoice(club({ uefaId: '1', logo: commons }))).toBe('uefa');
    expect(logoChoice(club({ logo: commons }))).toBe('commons');
    expect(logoChoice(club({}))).toBe('none');
  });
});
