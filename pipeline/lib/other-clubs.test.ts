import { describe, expect, it } from 'vitest';
import { addOtherClub, checkOtherClubs, pickCandidate, type Candidate } from './other-clubs-core.ts';

const cand = (qid: string, label: string, countries: string[] = []): Candidate => ({ qid, label, countries, countryNames: countries });
const assoc = [{ code: 'ENG', name: 'England', notes: null }];

describe('pickCandidate', () => {
  it('takes the only club', () => expect(pickCandidate([cand('Q1', 'Fleetwood Town F.C.')], 'Fleetwood Town')).toMatchObject({ status: 'found', candidate: { qid: 'Q1' } }));

  it('narrows by the association country, then by an exact label', () => {
    const list = [cand('Q1', 'Brescia Calcio', ['Q38']), cand('Q2', 'Brescia', ['Q38']), cand('Q3', 'Brescia Calcio', ['Q142'])];
    expect(pickCandidate(list, 'Brescia', 'Q38')).toMatchObject({ status: 'found', candidate: { qid: 'Q2' } });
  });

  it('does not narrow by a country no candidate has', () => {
    expect(pickCandidate([cand('Q1', 'A', ['Q38']), cand('Q2', 'B', ['Q38'])], 'C', 'Q145').status).toBe('ambiguous');
  });

  it('never guesses between equal fits, and says when nothing fits', () => {
    const two = pickCandidate([cand('Q1', 'FC Gloria', ['Q218']), cand('Q2', 'FC Gloria', ['Q218'])], 'FC Gloria', 'Q218');
    expect(two).toMatchObject({ status: 'ambiguous', candidates: [{ qid: 'Q1' }, { qid: 'Q2' }] });
    expect(pickCandidate([], 'Nothing')).toEqual({ status: 'none' });
  });

  it('matches labels ignoring case, accents and punctuation', () => {
    const list = [cand('Q1', 'Gloria Buzău'), cand('Q2', 'Gloria Buzau 1924 Foundation')];
    expect(pickCandidate(list, 'GLORIA BUZAU')).toMatchObject({ status: 'found', candidate: { qid: 'Q1' } });
  });
});

describe('the list', () => {
  const a = { qid: 'Q10', name: 'Fleetwood Town', association: 'ENG' };
  it('is kept sorted, and a club added twice is replaced, not repeated', () => {
    const list = addOtherClub(addOtherClub([], { qid: 'Q20', name: 'FC United', association: 'ENG' }), a);
    expect(list.map((c) => c.qid)).toEqual(['Q20', 'Q10']);
    expect(addOtherClub(list, { ...a, note: 'League Two' }).filter((c) => c.qid === 'Q10')).toEqual([{ ...a, note: 'League Two' }]);
  });
  it('reports bad QIDs, unknown associations and doubles', () => {
    expect(checkOtherClubs([a, { ...a }, { qid: 'x', name: 'Bad', association: 'XXX' }], assoc)).toEqual([
      'Fleetwood Town: Q10 is listed twice',
      'Bad: "x" is not a Wikidata QID',
      'Bad: unknown association XXX',
    ]);
  });
});
