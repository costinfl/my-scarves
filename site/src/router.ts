// Hash routes (#/club/Q123). GitHub Pages has no server-side fallback to index.html,
// so path routes like /my-scarves/club/Q123 would 404 on reload; hash routes never reach the server.
export type Route =
  | { view: 'home' }
  | { view: 'association'; code: string }
  | { view: 'league'; qid: string }
  | { view: 'club'; qid: string }
  | { view: 'edit'; qid: string }
  | { view: 'addScarf'; qid: string }
  | { view: 'addClub'; code: string }
  | { view: 'editScarf'; id: string }
  | { view: 'settings' }
  | { view: 'map'; mode: 'stadiums' | 'countries' }
  | { view: 'stats' }
  | { view: 'wall' }
  | { view: 'packs' }
  | { view: 'pack'; id: string }
  | { view: 'search'; query: string }
  | { view: 'notFound' };

export function parseRoute(hash: string): Route {
  const [view = '', arg = ''] = hash.replace(/^#\/?/, '').split('/');
  const value = decodeURIComponent(arg);
  switch (view) {
    case '':
      return { view: 'home' };
    case 'country':
      return value ? { view: 'association', code: value.toUpperCase() } : { view: 'notFound' };
    case 'league':
      return value ? { view: 'league', qid: value } : { view: 'notFound' };
    case 'club':
      return value ? { view: 'club', qid: value } : { view: 'notFound' };
    case 'edit':
      return value ? { view: 'edit', qid: value } : { view: 'notFound' };
    case 'add-scarf':
      return value ? { view: 'addScarf', qid: value } : { view: 'notFound' };
    case 'add-club':
      return value ? { view: 'addClub', code: value.toUpperCase() } : { view: 'notFound' };
    case 'edit-scarf':
      return value ? { view: 'editScarf', id: value } : { view: 'notFound' };
    case 'settings':
      return { view: 'settings' };
    case 'map':
      return { view: 'map', mode: value === 'countries' ? 'countries' : 'stadiums' };
    case 'stats':
      return { view: 'stats' };
    case 'wall':
      return { view: 'wall' };
    case 'packs':
      return { view: 'packs' };
    case 'pack':
      return value ? { view: 'pack', id: value } : { view: 'notFound' };
    case 'search':
      return { view: 'search', query: value };
    default:
      return { view: 'notFound' };
  }
}

export const href = {
  home: () => '#/',
  association: (code: string) => `#/country/${code}`,
  league: (qid: string) => `#/league/${qid}`,
  club: (qid: string) => `#/club/${qid}`,
  edit: (qid: string) => `#/edit/${qid}`,
  addScarf: (qid: string) => `#/add-scarf/${qid}`,
  addClub: (code: string) => `#/add-club/${code}`,
  editScarf: (id: string) => `#/edit-scarf/${encodeURIComponent(id)}`,
  settings: () => '#/settings',
  map: () => '#/map',
  progressMap: () => '#/map/countries',
  stats: () => '#/stats',
  wall: () => '#/wall',
  packs: () => '#/packs',
  pack: (id: string) => `#/pack/${encodeURIComponent(id)}`,
  search: (q: string) => `#/search/${encodeURIComponent(q)}`,
};
