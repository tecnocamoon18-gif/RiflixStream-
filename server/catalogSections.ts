import type { CategoryDef, MediaCard, ProviderId } from './types.ts';
import { getFrenchMangaCatalog } from './providers/frenchmanga.ts';
import { getFrenchStreamCatalog } from './providers/frenchstream.ts';
import { getFstvCatalog } from './providers/fstv.ts';
import { getMovixCatalog } from './providers/movix.ts';

export type SectionId = 'films' | 'series' | 'animes' | 'live';

interface SectionCategoryRoute extends CategoryDef {
  provider: ProviderId;
  sourceCategory: string;
}

export interface PublicSectionInfo {
  id: SectionId;
  label: string;
  categories: CategoryDef[];
}

const SECTION_ROUTES: Record<SectionId, { label: string; routes: SectionCategoryRoute[] }> = {
  films: {
    label: 'Films',
    routes: [
      { id: 'films:trending', label: 'Tendances', provider: 'movix', sourceCategory: 'movie/trending' },
      { id: 'films:popular', label: 'Populaires', provider: 'movix', sourceCategory: 'movie/popular' },
      { id: 'films:recent', label: 'Derniers ajouts', provider: 'frenchstream', sourceCategory: 'films' },
      { id: 'films:top_rated', label: 'Les mieux notés', provider: 'movix', sourceCategory: 'movie/top_rated' },
      { id: 'films:boxoffice', label: 'Box-office', provider: 'frenchstream', sourceCategory: 'films/box-office/' },
      { id: 'films:genre:28', label: 'Action', provider: 'movix', sourceCategory: 'movie/genre/28' },
      { id: 'films:genre:12', label: 'Aventure', provider: 'movix', sourceCategory: 'movie/genre/12' },
      { id: 'films:genre:16', label: 'Animation', provider: 'movix', sourceCategory: 'movie/genre/16' },
      { id: 'films:genre:35', label: 'Comédie', provider: 'movix', sourceCategory: 'movie/genre/35' },
      { id: 'films:genre:80', label: 'Crime & Policier', provider: 'movix', sourceCategory: 'movie/genre/80' },
      { id: 'films:genre:99', label: 'Documentaire', provider: 'movix', sourceCategory: 'movie/genre/99' },
      { id: 'films:genre:18', label: 'Drame', provider: 'movix', sourceCategory: 'movie/genre/18' },
      { id: 'films:genre:14', label: 'Fantastique', provider: 'movix', sourceCategory: 'movie/genre/14' },
      { id: 'films:genre:27', label: 'Horreur', provider: 'movix', sourceCategory: 'movie/genre/27' },
      { id: 'films:genre:878', label: 'Science-Fiction', provider: 'movix', sourceCategory: 'movie/genre/878' },
      { id: 'films:genre:53', label: 'Thriller', provider: 'movix', sourceCategory: 'movie/genre/53' },
    ],
  },
  series: {
    label: 'Séries',
    routes: [
      { id: 'series:popular', label: 'Populaires', provider: 'movix', sourceCategory: 'tv/popular' },
      { id: 'series:trending', label: 'Tendances', provider: 'movix', sourceCategory: 'tv/trending' },
      { id: 'series:recent', label: 'Derniers ajouts', provider: 'frenchstream', sourceCategory: 'series' },
      { id: 'series:on_the_air', label: 'En cours', provider: 'movix', sourceCategory: 'tv/on_the_air' },
      { id: 'series:top_rated', label: 'Les mieux notées', provider: 'movix', sourceCategory: 'tv/top_rated' },
      { id: 'series:provider:8', label: 'Séries Netflix', provider: 'movix', sourceCategory: 'tv/provider/8' },
      { id: 'series:provider:337', label: 'Séries Disney+', provider: 'movix', sourceCategory: 'tv/provider/337' },
      { id: 'series:provider:119', label: 'Séries Prime Video', provider: 'movix', sourceCategory: 'tv/provider/119' },
      { id: 'series:provider:350', label: 'Séries Apple TV+', provider: 'movix', sourceCategory: 'tv/provider/350' },
      { id: 'series:genre:10759', label: 'Action & Aventure', provider: 'movix', sourceCategory: 'tv/genre/10759' },
      { id: 'series:genre:35', label: 'Comédie', provider: 'movix', sourceCategory: 'tv/genre/35' },
      { id: 'series:genre:80', label: 'Crime', provider: 'movix', sourceCategory: 'tv/genre/80' },
      { id: 'series:genre:18', label: 'Drame', provider: 'movix', sourceCategory: 'tv/genre/18' },
      { id: 'series:genre:10765', label: 'Sci-Fi & Fantastique', provider: 'movix', sourceCategory: 'tv/genre/10765' },
    ],
  },
  animes: {
    label: 'Animes',
    routes: [
      { id: 'animes:latest', label: 'Nouveaux épisodes', provider: 'frenchmanga', sourceCategory: '/manga-streaming-1/' },
      { id: 'animes:popular', label: 'Populaires', provider: 'movix', sourceCategory: 'tv/anime' },
      { id: 'animes:series', label: 'Séries Anime', provider: 'frenchmanga', sourceCategory: '/animes/' },
      { id: 'animes:movies', label: "Films d'animation", provider: 'frenchmanga', sourceCategory: '/films-animes/' },
      { id: 'animes:vf', label: 'Version Française (VF)', provider: 'frenchmanga', sourceCategory: '/animes/vf/' },
      { id: 'animes:vostfr', label: 'VOSTFR', provider: 'frenchmanga', sourceCategory: '/animes/vostfr/' },
      { id: 'animes:action', label: 'Action', provider: 'frenchmanga', sourceCategory: '/animes/action/' },
      { id: 'animes:adventure', label: 'Aventure', provider: 'frenchmanga', sourceCategory: '/animes/aventure/' },
      { id: 'animes:comedy', label: 'Comédie', provider: 'frenchmanga', sourceCategory: '/animes/comedie/' },
      { id: 'animes:drama', label: 'Drame', provider: 'frenchmanga', sourceCategory: '/animes/drame/' },
      { id: 'animes:fantasy', label: 'Fantasy', provider: 'frenchmanga', sourceCategory: '/animes/fantaisie/' },
      { id: 'animes:scifi', label: 'Science-Fiction', provider: 'frenchmanga', sourceCategory: '/animes/sci-fi/' },
      { id: 'animes:shonen', label: 'Shōnen', provider: 'frenchmanga', sourceCategory: '/animes/shonen/' },
      { id: 'animes:seinen', label: 'Seinen', provider: 'frenchmanga', sourceCategory: '/animes/seinen/' },
    ],
  },
  live: {
    label: 'TV & Sport',
    routes: [
      { id: 'live:sport:live', label: 'Matchs en direct', horizontal: true, provider: 'fstv', sourceCategory: 'events:live' },
      { id: 'live:sport:today', label: "Matchs aujourd'hui", horizontal: true, provider: 'fstv', sourceCategory: 'events:today' },
      { id: 'live:sport:tomorrow', label: 'Matchs demain', horizontal: true, provider: 'fstv', sourceCategory: 'events:tomorrow' },
      { id: 'live:sport:upcoming', label: 'Matchs à venir', horizontal: true, provider: 'fstv', sourceCategory: 'events:upcoming' },
      { id: 'live:tv:all', label: 'Toutes les chaînes', horizontal: true, provider: 'fstv', sourceCategory: 'witv:all' },
      { id: 'live:tv:sport', label: 'Chaînes Sport', horizontal: true, provider: 'fstv', sourceCategory: 'witv:sport' },
      { id: 'live:tv:cinema', label: 'Chaînes Cinéma', horizontal: true, provider: 'fstv', sourceCategory: 'witv:cinema' },
      { id: 'live:tv:documentaire', label: 'Documentaires', horizontal: true, provider: 'fstv', sourceCategory: 'witv:documentaire' },
      { id: 'live:tv:generaliste', label: 'Généralistes', horizontal: true, provider: 'fstv', sourceCategory: 'witv:generaliste' },
      { id: 'live:tv:enfants', label: 'Jeunesse', horizontal: true, provider: 'fstv', sourceCategory: 'witv:enfants' },
      { id: 'live:tv:info', label: 'Chaînes Info', horizontal: true, provider: 'fstv', sourceCategory: 'witv:info' },
      { id: 'live:tv:musique', label: 'Chaînes Musique', horizontal: true, provider: 'fstv', sourceCategory: 'witv:musique' },
      { id: 'live:tv:belgique', label: 'Belgique', horizontal: true, provider: 'fstv', sourceCategory: 'witv:belgique' },
      { id: 'live:tv:suisse', label: 'Suisse', horizontal: true, provider: 'fstv', sourceCategory: 'witv:suisse' },
    ],
  },
};

export function getPublicSections(): PublicSectionInfo[] {
  return (Object.keys(SECTION_ROUTES) as SectionId[]).map((id) => ({
    id,
    label: SECTION_ROUTES[id].label,
    categories: SECTION_ROUTES[id].routes.map(({ id: catId, label, horizontal }) => ({
      id: catId,
      label,
      horizontal,
    })),
  }));
}

export async function fetchSectionCatalog(
  sectionId: SectionId,
  categoryId: string,
  page: number
): Promise<{ items: MediaCard[]; hasNext: boolean }> {
  const section = SECTION_ROUTES[sectionId];
  if (!section) return { items: [], hasNext: false };
  const route = section.routes.find((r) => r.id === categoryId) || section.routes[0];
  if (!route) return { items: [], hasNext: false };

  if (route.provider === 'movix') {
    return getMovixCatalog(route.sourceCategory, page);
  }
  if (route.provider === 'frenchstream') {
    return getFrenchStreamCatalog(route.sourceCategory, page);
  }
  if (route.provider === 'frenchmanga') {
    return getFrenchMangaCatalog(route.sourceCategory, page);
  }
  return getFstvCatalog(route.sourceCategory);
}
