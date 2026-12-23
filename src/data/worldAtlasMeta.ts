import { feature } from 'topojson-client';
import countries110m from 'world-atlas/countries-110m.json';
import countries50m from 'world-atlas/countries-50m.json';

export const MAX_MERCATOR_LAT = 83.5;

export function clampLat(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
}

/** Normalizes longitude [-180..180] to [-1..1] */
export function lonToNormX(lon: number): number {
  return lon / 180;
}

/** Web Mercator Y normalized to [-1..1] (y > 0 is North, y < 0 is South) */
export function latToNormY(lat: number): number {
  const rad = (clampLat(lat) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2)) / Math.PI;
}

export function normYToLat(yNorm: number): number {
  const clamped = Math.max(-1, Math.min(1, yNorm));
  return ((2 * Math.atan(Math.exp(clamped * Math.PI)) - Math.PI / 2) * 180) / Math.PI;
}

export interface AtlasCountry {
  id: string;
  name: string;
  colorIndex: number;
  isAntarctica: boolean;
  path2d: Path2D;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  // Simplified raw rings for coastal snapping (lon/lat pairs)
  coastRings: [number, number][][];
}

// Crisp Dutch wall-map atlas palette inspired by classic political world maps
export const LIGHT_ATLAS_COLORS = [
  '#f3a2ba', // soft rose pink (Canada, Australia, France, Mali, Peru)
  '#f6be6f', // warm amber orange (USA, Brazil, Norway, Kazakhstan, Saudi Arabia)
  '#b4db7b', // fresh lime green (Russia, India, Mexico, Algeria, Finland)
  '#b8a3e3', // soft lavender (Greenland, China, Argentina, Chad, Sweden)
  '#f6e37a', // butter yellow (UK, Libya, Mongolia, Colombia, Germany)
  '#89d3e6', // sky aqua (Indonesia, Ukraine, Iran, Venezuela, Turkey)
  '#8ad8b4', // mint sage (Spain, Egypt, Japan, South Africa, Ethiopia)
  '#f2a68a', // warm coral peach (Italy, Poland, Nigeria, Thailand, Chile)
];

// Balanced midnight-atlas palette so country shapes remain clear while ports/routes pop
export const DARK_ATLAS_COLORS = [
  '#2d2334', // muted plum
  '#2d281f', // muted bronze
  '#1b2f28', // deep pine
  '#26243a', // deep indigo
  '#2b2c20', // muted olive
  '#182d38', // deep teal-slate
  '#19302c', // deep sea-sage
  '#302323', // muted terracotta
];

export const LIGHT_OCEAN_LABEL = '#28648f';
export const DARK_OCEAN_LABEL = 'rgba(125, 211, 252, 0.36)';

// Explicit color index assignments for major & adjacent countries to avoid color clashes
const COUNTRY_COLOR_INDEX: Record<string, number> = {
  // North America
  '124': 0, // Canada -> pink
  '840': 1, // USA -> warm orange
  '484': 6, // Mexico -> mint green
  '304': 3, // Greenland -> lavender
  '192': 4, // Cuba
  '591': 1, // Panama
  // South America
  '076': 1, // Brazil -> warm orange
  '032': 4, // Argentina -> yellow
  '170': 6, // Colombia -> mint
  '862': 0, // Venezuela -> pink
  '604': 3, // Peru -> lavender
  '152': 7, // Chile -> peach
  '068': 2, // Bolivia -> green
  '218': 4, // Ecuador
  '600': 5, // Paraguay
  '858': 6, // Uruguay
  // Europe
  '528': 1, // Netherlands -> orange
  '056': 4, // Belgium -> yellow
  '276': 3, // Germany -> lavender
  '250': 0, // France -> pink
  '724': 6, // Spain -> mint
  '620': 1, // Portugal -> orange
  '826': 4, // UK -> yellow
  '372': 2, // Ireland -> green
  '380': 7, // Italy -> peach
  '756': 2, // Switzerland
  '040': 5, // Austria
  '616': 1, // Poland -> orange
  '578': 1, // Norway -> orange
  '752': 3, // Sweden -> lavender
  '246': 0, // Finland -> pink
  '208': 6, // Denmark
  '352': 2, // Iceland
  '804': 5, // Ukraine -> sky
  '112': 4, // Belarus
  '642': 6, // Romania
  '300': 0, // Greece
  '792': 7, // Turkey -> peach
  // Eurasia & Asia
  '643': 2, // Russia -> lime green
  '398': 1, // Kazakhstan -> orange
  '156': 3, // China -> lavender
  '496': 4, // Mongolia -> yellow
  '356': 0, // India -> pink
  '586': 2, // Pakistan
  '004': 5, // Afghanistan
  '364': 5, // Iran -> sky
  '368': 4, // Iraq
  '682': 2, // Saudi Arabia -> green
  '512': 0, // Oman
  '887': 7, // Yemen
  '784': 1, // UAE
  '392': 0, // Japan -> pink
  '410': 6, // South Korea -> mint
  '408': 1, // North Korea
  '704': 7, // Vietnam
  '764': 1, // Thailand
  '104': 6, // Myanmar
  '458': 4, // Malaysia
  '360': 5, // Indonesia -> sky
  '608': 0, // Philippines
  '702': 0, // Singapore
  '158': 4, // Taiwan
  // Africa
  '504': 7, // Morocco
  '012': 0, // Algeria -> pink
  '434': 4, // Libya -> yellow
  '818': 6, // Egypt -> mint
  '788': 3, // Tunisia
  '478': 2, // Mauritania
  '466': 5, // Mali
  '562': 1, // Niger
  '148': 3, // Chad
  '729': 7, // Sudan
  '231': 2, // Ethiopia
  '706': 1, // Somalia
  '404': 4, // Kenya
  '834': 6, // Tanzania
  '566': 2, // Nigeria
  '180': 3, // DR Congo
  '024': 1, // Angola
  '516': 4, // Namibia
  '710': 1, // South Africa -> orange
  '508': 0, // Mozambique
  '450': 3, // Madagascar
  '894': 7, // Zambia
  '716': 2, // Zimbabwe
  '072': 5, // Botswana
  // Oceania
  '036': 0, // Australia -> pink
  '554': 1, // New Zealand -> orange
  '598': 7, // Papua New Guinea
};

function getColorIndex(id: string, name: string): number {
  if (id in COUNTRY_COLOR_INDEX) return COUNTRY_COLOR_INDEX[id];
  let hash = 0;
  const key = id || name;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return hash % LIGHT_ATLAS_COLORS.length;
}

export interface AtlasLabel {
  id: string;
  text: string;
  lon: number;
  lat: number;
  minZoom: number;
  maxZoom?: number;
  kind: 'country' | 'ocean' | 'sea';
  letterSpacing?: boolean;
}

export const ATLAS_LABELS: AtlasLabel[] = [
  // Oceans (always visible at global zoom, fade smoothly when zoomed way in)
  { id: 'oc-na', text: 'NOORD-ATLANTISCHE\nOCEAAN', lon: -40, lat: 31, minZoom: 0.7, maxZoom: 4.5, kind: 'ocean', letterSpacing: true },
  { id: 'oc-sa', text: 'ZUID-ATLANTISCHE\nOCEAAN', lon: -16, lat: -24, minZoom: 0.7, maxZoom: 4.5, kind: 'ocean', letterSpacing: true },
  { id: 'oc-np', text: 'NOORDELIJKE\nGROTE OCEAAN', lon: -152, lat: 24, minZoom: 0.7, maxZoom: 4.5, kind: 'ocean', letterSpacing: true },
  { id: 'oc-sp', text: 'ZUIDELIJKE\nGROTE OCEAAN', lon: -128, lat: -24, minZoom: 0.7, maxZoom: 4.5, kind: 'ocean', letterSpacing: true },
  { id: 'oc-np-e', text: 'GROTE\nOCEAAN', lon: 152, lat: 18, minZoom: 0.7, maxZoom: 4.0, kind: 'ocean', letterSpacing: true },
  { id: 'oc-in', text: 'INDISCHE\nOCEAAN', lon: 78, lat: -20, minZoom: 0.7, maxZoom: 4.5, kind: 'ocean', letterSpacing: true },
  { id: 'oc-ar', text: 'NOORDELIJKE IJSZEE', lon: 25, lat: 78, minZoom: 0.7, maxZoom: 4.5, kind: 'ocean', letterSpacing: true },
  { id: 'oc-so', text: 'ZUIDELIJKE OCEAAN', lon: 35, lat: -58, minZoom: 0.7, maxZoom: 4.0, kind: 'ocean', letterSpacing: true },

  // Major Seas (appear from subtle zoom)
  { id: 'sea-med', text: 'Middellandse Zee', lon: 18, lat: 35.5, minZoom: 1.5, kind: 'sea' },
  { id: 'sea-ns', text: 'Noordzee', lon: 3.2, lat: 56.2, minZoom: 2.2, kind: 'sea' },
  { id: 'sea-bal', text: 'Oostzee', lon: 19.5, lat: 58.2, minZoom: 2.4, kind: 'sea' },
  { id: 'sea-red', text: 'Rode Zee', lon: 38.5, lat: 20.5, minZoom: 2.0, kind: 'sea' },
  { id: 'sea-arb', text: 'Arabische Zee', lon: 64, lat: 15, minZoom: 1.5, kind: 'sea' },
  { id: 'sea-ben', text: 'Golf van Bengalen', lon: 88, lat: 14, minZoom: 1.6, kind: 'sea' },
  { id: 'sea-scs', text: 'Zuid-Chinese Zee', lon: 114, lat: 13, minZoom: 1.6, kind: 'sea' },
  { id: 'sea-jap', text: 'Japanse Zee', lon: 134, lat: 40, minZoom: 2.0, kind: 'sea' },
  { id: 'sea-car', text: 'Caraïbische Zee', lon: -75, lat: 15.5, minZoom: 1.5, kind: 'sea' },
  { id: 'sea-mex', text: 'Golf van Mexico', lon: -90, lat: 25, minZoom: 1.5, kind: 'sea' },
  { id: 'sea-hud', text: 'Hudsonbaai', lon: -85, lat: 60, minZoom: 1.5, kind: 'sea' },
  { id: 'sea-blk', text: 'Zwarte Zee', lon: 34, lat: 43.2, minZoom: 2.4, kind: 'sea' },
  { id: 'sea-tas', text: 'Tasmanzee', lon: 160, lat: -38, minZoom: 1.8, kind: 'sea' },

  // Major Countries (visible at global zoom)
  { id: 'c-can', text: 'CANADA', lon: -106, lat: 58, minZoom: 0.7, kind: 'country' },
  { id: 'c-usa', text: 'VERENIGDE STATEN', lon: -99, lat: 39, minZoom: 0.7, kind: 'country' },
  { id: 'c-ala', text: 'ALASKA', lon: -152, lat: 64, minZoom: 0.9, kind: 'country' },
  { id: 'c-mex', text: 'MEXICO', lon: -102, lat: 23, minZoom: 1.0, kind: 'country' },
  { id: 'c-grl', text: 'GROENLAND', lon: -42, lat: 72, minZoom: 0.7, kind: 'country' },
  { id: 'c-bra', text: 'BRAZILIË', lon: -53, lat: -10, minZoom: 0.7, kind: 'country' },
  { id: 'c-arg', text: 'ARGENTINIË', lon: -65, lat: -36, minZoom: 0.9, kind: 'country' },
  { id: 'c-rus', text: 'RUSLAND', lon: 94, lat: 62, minZoom: 0.7, kind: 'country' },
  { id: 'c-kaz', text: 'KAZACHSTAN', lon: 67, lat: 48, minZoom: 1.1, kind: 'country' },
  { id: 'c-chn', text: 'CHINA', lon: 104, lat: 35, minZoom: 0.7, kind: 'country' },
  { id: 'c-ind', text: 'INDIA', lon: 79, lat: 22, minZoom: 0.8, kind: 'country' },
  { id: 'c-aus', text: 'AUSTRALIË', lon: 134, lat: -25, minZoom: 0.7, kind: 'country' },
  { id: 'c-sau', text: 'SAOEDI-ARABIË', lon: 45, lat: 24, minZoom: 1.1, kind: 'country' },
  { id: 'c-alg', text: 'ALGERIJE', lon: 2.5, lat: 28, minZoom: 1.1, kind: 'country' },
  { id: 'c-lib', text: 'LIBIË', lon: 17.5, lat: 27, minZoom: 1.3, kind: 'country' },
  { id: 'c-egy', text: 'EGYPTE', lon: 30, lat: 26.5, minZoom: 1.3, kind: 'country' },
  { id: 'c-drc', text: 'D.R. CONGO', lon: 23.5, lat: -3, minZoom: 1.2, kind: 'country' },
  { id: 'c-zaf', text: 'ZUID-AFRIKA', lon: 24.5, lat: -29, minZoom: 1.1, kind: 'country' },
  { id: 'c-idn', text: 'INDONESIË', lon: 114, lat: -2.5, minZoom: 1.2, kind: 'country' },
  { id: 'c-irn', text: 'IRAN', lon: 54, lat: 32.5, minZoom: 1.3, kind: 'country' },
  { id: 'c-mng', text: 'MONGOLIË', lon: 103, lat: 46.8, minZoom: 1.3, kind: 'country' },

  // Medium-Zoom Countries
  { id: 'c-per', text: 'PERU', lon: -75.5, lat: -10, minZoom: 1.5, kind: 'country' },
  { id: 'c-col', text: 'COLOMBIA', lon: -73.5, lat: 4, minZoom: 1.6, kind: 'country' },
  { id: 'c-ven', text: 'VENEZUELA', lon: -66.5, lat: 7.5, minZoom: 1.8, kind: 'country' },
  { id: 'c-chl', text: 'CHILI', lon: -71, lat: -35, minZoom: 1.7, kind: 'country' },
  { id: 'c-bol', text: 'BOLIVIA', lon: -64.5, lat: -17, minZoom: 1.8, kind: 'country' },
  { id: 'c-nor', text: 'NOORWEGEN', lon: 9.5, lat: 62, minZoom: 1.5, kind: 'country' },
  { id: 'c-swe', text: 'ZWEDEN', lon: 16, lat: 62.5, minZoom: 1.5, kind: 'country' },
  { id: 'c-fin', text: 'FINLAND', lon: 26, lat: 64.5, minZoom: 1.6, kind: 'country' },
  { id: 'c-fra', text: 'FRANKRIJK', lon: 2.5, lat: 46.5, minZoom: 1.6, kind: 'country' },
  { id: 'c-esp', text: 'SPANJE', lon: -4, lat: 40, minZoom: 1.6, kind: 'country' },
  { id: 'c-gbr', text: 'VERENIGD KONINKRIJK', lon: -2.2, lat: 54, minZoom: 1.8, kind: 'country' },
  { id: 'c-deu', text: 'DUITSLAND', lon: 10.4, lat: 51.2, minZoom: 1.9, kind: 'country' },
  { id: 'c-ita', text: 'ITALIË', lon: 12.5, lat: 42.5, minZoom: 1.9, kind: 'country' },
  { id: 'c-pol', text: 'POLEN', lon: 19.3, lat: 52.1, minZoom: 2.1, kind: 'country' },
  { id: 'c-ukr', text: 'OEKRAÏNE', lon: 31.5, lat: 49, minZoom: 1.6, kind: 'country' },
  { id: 'c-tur', text: 'TURKIJE', lon: 35, lat: 39, minZoom: 1.6, kind: 'country' },
  { id: 'c-mar', text: 'MAROKKO', lon: -6.5, lat: 31.5, minZoom: 1.7, kind: 'country' },
  { id: 'c-sdn', text: 'SOEDAN', lon: 30, lat: 16, minZoom: 1.5, kind: 'country' },
  { id: 'c-eth', text: 'ETHIOPIË', lon: 39.5, lat: 9, minZoom: 1.6, kind: 'country' },
  { id: 'c-nga', text: 'NIGERIA', lon: 8, lat: 9.5, minZoom: 1.7, kind: 'country' },
  { id: 'c-tza', text: 'TANZANIA', lon: 35, lat: -6, minZoom: 1.8, kind: 'country' },
  { id: 'c-ago', text: 'ANGOLA', lon: 17.5, lat: -12.5, minZoom: 1.8, kind: 'country' },
  { id: 'c-nam', text: 'NAMIBIË', lon: 17.5, lat: -22, minZoom: 1.8, kind: 'country' },
  { id: 'c-mdg', text: 'MADAGASKAR', lon: 46.8, lat: -19, minZoom: 1.6, kind: 'country' },
  { id: 'c-pak', text: 'PAKISTAN', lon: 69, lat: 30, minZoom: 1.7, kind: 'country' },
  { id: 'c-jpn', text: 'JAPAN', lon: 138, lat: 36.5, minZoom: 1.4, kind: 'country' },
  { id: 'c-tha', text: 'THAILAND', lon: 101, lat: 15.5, minZoom: 2.0, kind: 'country' },
  { id: 'c-vnm', text: 'VIETNAM', lon: 107.5, lat: 16, minZoom: 2.2, kind: 'country' },
  { id: 'c-phl', text: 'FILIPIJNEN', lon: 122.5, lat: 12.5, minZoom: 1.8, kind: 'country' },
  { id: 'c-nzl', text: 'NIEUW-ZEELAND', lon: 172.5, lat: -41.5, minZoom: 1.4, kind: 'country' },
  { id: 'c-isl', text: 'IJSLAND', lon: -19, lat: 65, minZoom: 1.9, kind: 'country' },

  // Deep-Zoom Countries & Strategic Maritime Hubs
  { id: 'c-nld', text: 'NEDERLAND', lon: 5.4, lat: 52.3, minZoom: 3.6, kind: 'country' },
  { id: 'c-bel', text: 'BELGIË', lon: 4.5, lat: 50.6, minZoom: 4.0, kind: 'country' },
  { id: 'c-dnk', text: 'DENEMARKEN', lon: 9.5, lat: 56.1, minZoom: 3.4, kind: 'country' },
  { id: 'c-prt', text: 'PORTUGAL', lon: -8.1, lat: 39.6, minZoom: 3.0, kind: 'country' },
  { id: 'c-irl', text: 'IERLAND', lon: -8.0, lat: 53.3, minZoom: 3.0, kind: 'country' },
  { id: 'c-grc', text: 'GRIEKENLAND', lon: 22.0, lat: 39.0, minZoom: 3.0, kind: 'country' },
  { id: 'c-kor', text: 'ZUID-KOREA', lon: 127.8, lat: 36.2, minZoom: 2.8, kind: 'country' },
  { id: 'c-mys', text: 'MALEISIË', lon: 102.2, lat: 3.8, minZoom: 2.6, kind: 'country' },
  { id: 'c-sgp', text: 'SINGAPORE', lon: 103.85, lat: 1.35, minZoom: 5.5, kind: 'country' },
  { id: 'c-pan', text: 'PANAMA', lon: -80.1, lat: 8.6, minZoom: 3.6, kind: 'country' },
  { id: 'c-cub', text: 'CUBA', lon: -79.0, lat: 21.8, minZoom: 2.4, kind: 'country' },
  { id: 'c-lka', text: 'SRI LANKA', lon: 80.7, lat: 7.7, minZoom: 3.2, kind: 'country' },
  { id: 'c-twn', text: 'TAIWAN', lon: 121.0, lat: 23.7, minZoom: 3.2, kind: 'country' },
  { id: 'c-are', text: 'V.A.E.', lon: 54.4, lat: 24.0, minZoom: 3.4, kind: 'country' },
  { id: 'c-omn', text: 'OMAN', lon: 56.5, lat: 21.0, minZoom: 2.6, kind: 'country' },
  { id: 'c-yem', text: 'JEMEN', lon: 47.5, lat: 15.5, minZoom: 2.5, kind: 'country' },
];

/**
 * Unwraps a polygon ring across the antimeridian (±180°) so regions like
 * Chukotka (Russia) and Fiji form continuous shapes without horizontal line artifacts.
 */
function unwrapRingLon(ring: [number, number][]): [number, number][] {
  if (ring.length === 0) return ring;
  const out: [number, number][] = [[ring[0][0], ring[0][1]]];
  let prevLon = ring[0][0];
  for (let i = 1; i < ring.length; i++) {
    let lon = ring[i][0];
    while (lon - prevLon > 180) lon -= 360;
    while (lon - prevLon < -180) lon += 360;
    out.push([lon, ring[i][1]]);
    prevLon = lon;
  }
  return out;
}

function buildCountriesFromTopo(topo: any): AtlasCountry[] {
  const geo = feature(topo, topo.objects.countries) as any;
  const features = geo.type === 'FeatureCollection' ? geo.features : [geo];
  const result: AtlasCountry[] = [];

  for (const f of features) {
    const id = String(f.id ?? f.properties?.name ?? '');
    const name = String(f.properties?.name ?? id);
    const isAntarctica = id === '010' || name === 'Antarctica';
    // Skip Antarctica in atlas geometry just like classic world shipping maps (keep focus on navigable latitudes)
    if (isAntarctica) continue;

    const geom = f.geometry;
    if (!geom) continue;

    const polygons: [number, number][][][] =
      geom.type === 'Polygon'
        ? [geom.coordinates]
        : geom.type === 'MultiPolygon'
          ? geom.coordinates
          : [];

    const path = new Path2D();
    const coastRings: [number, number][][] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const poly of polygons) {
      for (let rIdx = 0; rIdx < poly.length; rIdx++) {
        const rawRing = poly[rIdx];
        if (!rawRing || rawRing.length < 3) continue;
        const ring = unwrapRingLon(rawRing);
        if (rIdx === 0) coastRings.push(rawRing);

        for (let i = 0; i < ring.length; i++) {
          const [lon, lat] = ring[i];
          const nx = lonToNormX(lon);
          const ny = -latToNormY(lat); // canvas Y increases downward
          if (nx < minX) minX = nx;
          if (nx > maxX) maxX = nx;
          if (ny < minY) minY = ny;
          if (ny > maxY) maxY = ny;
          if (i === 0) path.moveTo(nx, ny);
          else path.lineTo(nx, ny);
        }
        path.closePath();
      }
    }

    if (!Number.isFinite(minX)) continue;
    result.push({
      id,
      name,
      colorIndex: getColorIndex(id, name),
      isAntarctica,
      path2d: path,
      minX,
      maxX,
      minY,
      maxY,
      coastRings,
    });
  }

  return result;
}

let cached110m: AtlasCountry[] | null = null;
let cached50m: AtlasCountry[] | null = null;

export function getAtlasCountries(highDetail: boolean): AtlasCountry[] {
  if (highDetail) {
    if (!cached50m) cached50m = buildCountriesFromTopo(countries50m as any);
    return cached50m;
  }
  if (!cached110m) cached110m = buildCountriesFromTopo(countries110m as any);
  return cached110m;
}
