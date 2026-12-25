import { StampCategory, TribeMapPick } from '../types/karvaan';
import { DESTINATION_COORDS } from '../utils/passportUtils';

export interface CuratedIndianPlaceEntry {
  key: string;
  title: string;
  city: string;
  destinationId: string;
  lat: number;
  lng: number;
  category: StampCategory;
  openingHours: string;
  tribeTip: string;
  stampCount: number;
}

export const CURATED_INDIA_PLACES: CuratedIndianPlaceEntry[] = [
  // Hampi
  {
    key: 'vittala',
    title: 'Vittala Temple & Stone Chariot',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3422,
    lng: 76.4747,
    category: 'Culture',
    openingHours: '08:30 AM – 05:30 PM',
    tribeTip: 'Arrive right at 8:30 AM for quiet shadow angles on the stone chariot.',
    stampCount: 42,
  },
  {
    key: 'virupaksha',
    title: 'Virupaksha Sunrise & Hemakuta',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.335,
    lng: 76.46,
    category: 'Culture',
    openingHours: '06:00 AM – 08:30 PM',
    tribeTip: 'Climb the smooth granite slabs of Hemakuta Hill before dawn.',
    stampCount: 51,
  },
  {
    key: 'mango tree',
    title: 'Mango Tree Cafe',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3366,
    lng: 76.4581,
    category: 'Food',
    openingHours: '08:00 AM – 10:00 PM',
    tribeTip: 'Order the banana leaf thali and cardamom chai on the shaded deck.',
    stampCount: 38,
  },
  {
    key: 'matanga',
    title: 'Matanga Hill 360° Sunrise Climb',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3338,
    lng: 76.4694,
    category: 'Adventure',
    openingHours: '05:30 AM – 06:30 PM',
    tribeTip: 'Carry a small torch for the pre-dawn boulder steps.',
    stampCount: 34,
  },
  {
    key: 'sanapur',
    title: 'Coracle Ferry & Sanapur Lake',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3602,
    lng: 76.4472,
    category: 'Adventure',
    openingHours: '07:00 AM – 05:30 PM',
    tribeTip: 'Tungabhadra coracle boats wrap up by 5:30 PM sharp.',
    stampCount: 29,
  },
  {
    key: 'laughing buddha',
    title: 'Laughing Buddha Paddy Lunch',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3414,
    lng: 76.4534,
    category: 'Food',
    openingHours: '08:30 AM – 10:30 PM',
    tribeTip: 'Grab the corner floor cushions facing the green paddy palms.',
    stampCount: 27,
  },
  {
    key: 'lotus mahal',
    title: 'Lotus Mahal & Elephant Stables',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3204,
    lng: 76.4718,
    category: 'Culture',
    openingHours: '08:00 AM – 06:00 PM',
    tribeTip: 'Same ASI ticket covers both Lotus Mahal and Vittala Temple.',
    stampCount: 24,
  },
  {
    key: 'queen’s bath',
    title: 'Queen’s Bath & Pushkarani Stepwell',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3132,
    lng: 76.4682,
    category: 'Culture',
    openingHours: '08:00 AM – 06:00 PM',
    tribeTip: 'Look for the geometric vaulted balconies inside the courtyard.',
    stampCount: 19,
  },
  {
    key: 'anjanadri',
    title: 'Sunset Bouldering at Anjanadri',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3591,
    lng: 76.4614,
    category: 'Adventure',
    openingHours: '06:00 AM – 07:00 PM',
    tribeTip: '575 steps up — start 45 minutes before sunset.',
    stampCount: 31,
  },
  {
    key: 'anegundi',
    title: 'Anegundi Village Craft Trail',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3519,
    lng: 76.4911,
    category: 'Culture',
    openingHours: '09:00 AM – 05:30 PM',
    tribeTip: 'Cross via the Anegundi river ferry for banana-fibre artisans.',
    stampCount: 18,
  },
  {
    key: 'kamalapur',
    title: 'Archaeological Museum, Kamalapur',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3025,
    lng: 76.4728,
    category: 'Culture',
    openingHours: '10:00 AM – 05:00 PM',
    tribeTip: 'Cool indoor gallery with Vijayanagara relief sculptures.',
    stampCount: 16,
  },
  {
    key: 'kishkinda',
    title: 'Kishkinda Trust Craft Workshop',
    city: 'Hampi',
    destinationId: 'hampi',
    lat: 15.3504,
    lng: 76.4898,
    category: 'Culture',
    openingHours: '09:30 AM – 05:00 PM',
    tribeTip: 'Sheltered courtyard weaving workshops with Anegundi women.',
    stampCount: 14,
  },
  // Ziro Valley
  {
    key: 'hong',
    title: 'Hong Village Rice Terraces',
    city: 'Ziro Valley',
    destinationId: 'ziro',
    lat: 27.5326,
    lng: 93.8342,
    category: 'Nature',
    openingHours: '06:00 AM – 06:00 PM',
    tribeTip: 'Walk quietly along bamboo bund paths at morning mist.',
    stampCount: 26,
  },
  {
    key: 'talley',
    title: 'Talley Valley Cloud Forest',
    city: 'Ziro Valley',
    destinationId: 'ziro',
    lat: 27.5542,
    lng: 93.9225,
    category: 'Nature',
    openingHours: '07:00 AM – 04:00 PM',
    tribeTip: 'Hire a local Apatani forest guide at Hapoli before heading in.',
    stampCount: 19,
  },
  {
    key: 'kile pakho',
    title: 'Kile Pakho Ridge Viewpoint',
    city: 'Ziro Valley',
    destinationId: 'ziro',
    lat: 27.5681,
    lng: 93.8224,
    category: 'Nature',
    openingHours: '06:00 AM – 06:00 PM',
    tribeTip: 'Clear mornings reveal distant Himalayan snow crests.',
    stampCount: 22,
  },
  {
    key: 'apatani hearth',
    title: 'Apatani Bamboo Hearth Kitchen',
    city: 'Ziro Valley',
    destinationId: 'ziro',
    lat: 27.5471,
    lng: 93.8286,
    category: 'Food',
    openingHours: '10:30 AM – 08:30 PM',
    tribeTip: 'Try bamboo-steamed rice and wild aromatic herbs.',
    stampCount: 21,
  },
  // Gokarna
  {
    key: 'kudle',
    title: 'Kudle to Paradise Cove Cliff Walk',
    city: 'Gokarna',
    destinationId: 'gokarna',
    lat: 14.5315,
    lng: 74.3144,
    category: 'Adventure',
    openingHours: '06:00 AM – 06:30 PM',
    tribeTip: 'Start before 7 AM with grippy sandals for the headland rocks.',
    stampCount: 37,
  },
  {
    key: 'om beach',
    title: 'Om & Half Moon Beach Trail',
    city: 'Gokarna',
    destinationId: 'gokarna',
    lat: 14.5194,
    lng: 74.3231,
    category: 'Nature',
    openingHours: 'Open 24h · Best 6 AM – 7 PM',
    tribeTip: 'Sunset kayaks launch from the sheltered western curve.',
    stampCount: 44,
  },
  {
    key: 'namaste',
    title: 'Namaste Cliff Shack',
    city: 'Gokarna',
    destinationId: 'gokarna',
    lat: 14.5208,
    lng: 74.3212,
    category: 'Food',
    openingHours: '07:30 AM – 10:30 PM',
    tribeTip: 'Sea-facing breakfast counter right on Om Beach curve.',
    stampCount: 30,
  },
  {
    key: 'koti tirtha',
    title: 'Car Street & Koti Tirtha',
    city: 'Gokarna',
    destinationId: 'gokarna',
    lat: 14.5441,
    lng: 74.3186,
    category: 'Culture',
    openingHours: '06:00 AM – 08:00 PM',
    tribeTip: 'Quiet temple tank ringed by traditional tiled Konkan homes.',
    stampCount: 23,
  },
  // Spiti Valley
  {
    key: 'key gompa',
    title: 'Key Monastery (Ki Gompa)',
    city: 'Spiti Valley',
    destinationId: 'spiti',
    lat: 32.2981,
    lng: 78.0119,
    category: 'Culture',
    openingHours: '07:00 AM – 06:00 PM',
    tribeTip: 'Monks serve warm butter tea to quiet morning visitors.',
    stampCount: 46,
  },
  {
    key: 'chicham',
    title: 'Chicham Canyon Bridge',
    city: 'Spiti Valley',
    destinationId: 'spiti',
    lat: 32.3452,
    lng: 78.0064,
    category: 'Adventure',
    openingHours: '06:00 AM – 07:00 PM',
    tribeTip: 'Cross slowly — wind gusts peak across the 13,596 ft gorge.',
    stampCount: 33,
  },
  {
    key: 'hikkim',
    title: 'World’s Highest Post Office (Hikkim)',
    city: 'Spiti Valley',
    destinationId: 'spiti',
    lat: 32.2435,
    lng: 78.0815,
    category: 'Culture',
    openingHours: '10:00 AM – 04:00 PM',
    tribeTip: 'Bring cash for stamps to mail postcards from 14,567 ft.',
    stampCount: 39,
  },
  {
    key: 'langza',
    title: 'Langza Fossil Plateau',
    city: 'Spiti Valley',
    destinationId: 'spiti',
    lat: 32.2756,
    lng: 78.0758,
    category: 'Nature',
    openingHours: 'Open 24h · Best Dusk',
    tribeTip: 'Milky Way rises cleanly behind the golden Buddha statue.',
    stampCount: 28,
  },
  // Kerala
  {
    key: 'kainakary',
    title: 'Kainakary Narrow Canal Shikara',
    city: 'Alleppey & Kumarakom',
    destinationId: 'kerala',
    lat: 9.4852,
    lng: 76.3821,
    category: 'Nature',
    openingHours: '06:00 AM – 06:00 PM',
    tribeTip: '6:30 AM wooden canoes glide past kingfishers before motor traffic.',
    stampCount: 35,
  },
  {
    key: 'kumarakom',
    title: 'Kumarakom Bird Sanctuary',
    city: 'Alleppey & Kumarakom',
    destinationId: 'kerala',
    lat: 9.6272,
    lng: 76.4286,
    category: 'Nature',
    openingHours: '06:30 AM – 05:00 PM',
    tribeTip: 'Walk the shaded lagoon boardwalk inside the first hour.',
    stampCount: 25,
  },
  // Udaipur
  {
    key: 'gangaur',
    title: 'Gangaur Ghat & Jagdish Temple',
    city: 'Udaipur',
    destinationId: 'udaipur',
    lat: 24.5797,
    lng: 73.6815,
    category: 'Culture',
    openingHours: '05:30 AM – 09:30 PM',
    tribeTip: 'Golden stone arches glow softly as lanterns reflect at dusk.',
    stampCount: 48,
  },
  {
    key: 'sajjangarh',
    title: 'Sajjangarh Monsoon Palace',
    city: 'Udaipur',
    destinationId: 'udaipur',
    lat: 24.5936,
    lng: 73.6391,
    category: 'Nature',
    openingHours: '09:00 AM – 06:00 PM',
    tribeTip: 'Best panoramic sweep across Lake Pichola and the Aravalli hills.',
    stampCount: 32,
  },
  {
    key: 'jheel',
    title: 'Jheel Ginger Coffee Bar',
    city: 'Udaipur',
    destinationId: 'udaipur',
    lat: 24.5801,
    lng: 73.6813,
    category: 'Food',
    openingHours: '07:30 AM – 10:30 PM',
    tribeTip: 'Upper window table overlooks the Bagore ki Haveli steps.',
    stampCount: 29,
  },
];

export const CURATED_TRIBE_PICKS: TribeMapPick[] = [
  {
    id: 'tribe-hampi-1',
    title: 'Hemakuta Sunset Pavilion',
    city: 'Hampi',
    category: 'Culture',
    lat: 15.3324,
    lng: 76.4586,
    stampCount: 24,
    tip: 'Locals gather on the double-storied granite porch for silent orange sunsets.',
    openingHours: '06:00 AM – 07:00 PM',
    estimatedCost: 0,
    duration: '1h',
    indoor: false,
  },
  {
    id: 'tribe-hampi-2',
    title: 'Hampi Bazaar Covered Chai & Book Nook',
    city: 'Hampi',
    category: 'Food',
    lat: 15.3342,
    lng: 76.4631,
    stampCount: 19,
    tip: 'Cardamom filter kaapi and second-hand history paperbacks.',
    openingHours: '07:30 AM – 08:30 PM',
    estimatedCost: 250,
    duration: '1h',
    indoor: true,
  },
  {
    id: 'tribe-ziro-1',
    title: 'Naara Aaba Bamboo Terrace Deck',
    city: 'Ziro Valley',
    category: 'Food',
    lat: 27.5515,
    lng: 93.8415,
    stampCount: 17,
    tip: 'Warm local millet brew & hillside views over Apatani terraces.',
    openingHours: '10:00 AM – 06:30 PM',
    estimatedCost: 450,
    duration: '1.5h',
    indoor: true,
  },
  {
    id: 'tribe-gokarna-1',
    title: 'Half Moon Cove Hidden Swing',
    city: 'Gokarna',
    category: 'Nature',
    lat: 14.5162,
    lng: 74.3264,
    stampCount: 22,
    tip: 'Accessible only by the rocky trail past Om Beach — quietest swim cove.',
    openingHours: '06:30 AM – 06:30 PM',
    estimatedCost: 0,
    duration: '1.5h',
    indoor: false,
  },
  {
    id: 'tribe-spiti-1',
    title: 'Kaza Solar Bakery & Bukhari Lounge',
    city: 'Spiti Valley',
    category: 'Food',
    lat: 32.2266,
    lng: 78.0715,
    stampCount: 28,
    tip: 'Warm wood-stove seating with freshly baked yak-cheese buns.',
    openingHours: '08:00 AM – 08:00 PM',
    estimatedCost: 350,
    duration: '1h',
    indoor: true,
  },
  {
    id: 'tribe-kerala-1',
    title: 'Kumarakom Toddy Palm Kayak Bend',
    city: 'Alleppey & Kumarakom',
    category: 'Adventure',
    lat: 9.6095,
    lng: 76.4251,
    stampCount: 16,
    tip: 'Calm shaded backwater bend ideal for golden-hour paddling.',
    openingHours: '06:30 AM – 05:30 PM',
    estimatedCost: 600,
    duration: '1.5h',
    indoor: false,
  },
  {
    id: 'tribe-udaipur-1',
    title: 'Ambrai Ghat Mirror Steps',
    city: 'Udaipur',
    category: 'Nightlife',
    lat: 24.5784,
    lng: 73.6791,
    stampCount: 31,
    tip: 'Reflections of City Palace lanterns shimmer after 7 PM.',
    openingHours: '06:00 AM – 10:30 PM',
    estimatedCost: 150,
    duration: '1h',
    indoor: false,
  },
];

function inferDestinationIdFromText(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('hampi') || lower.includes('anegundi') || lower.includes('kamalapur')) {
    return 'hampi';
  }
  if (lower.includes('ziro') || lower.includes('hapoli') || lower.includes('hong')) {
    return 'ziro';
  }
  if (lower.includes('gokarna') || lower.includes('kudle') || lower.includes('om beach')) {
    return 'gokarna';
  }
  if (lower.includes('spiti') || lower.includes('kaza') || lower.includes('langza')) {
    return 'spiti';
  }
  if (lower.includes('kerala') || lower.includes('alleppey') || lower.includes('kumarakom')) {
    return 'kerala';
  }
  if (lower.includes('udaipur') || lower.includes('pichola') || lower.includes('gangaur')) {
    return 'udaipur';
  }
  return 'hampi';
}

/**
 * Resolves coordinates deterministically from Karvaan's curated India catalog
 * or computes a realistic nearby spread around the destination center so
 * every stop, highlight, and rescue preview always plots accurately offline or online.
 */
export function resolveKnownIndianPlace(
  query: string,
  destinationHint?: string
): {
  lat: number;
  lng: number;
  openingHours: string;
  tribeTip: string;
  matchedCurated?: CuratedIndianPlaceEntry;
} {
  const haystack = `${query} ${destinationHint || ''}`.toLowerCase();

  for (const entry of CURATED_INDIA_PLACES) {
    if (haystack.includes(entry.key)) {
      return {
        lat: entry.lat,
        lng: entry.lng,
        openingHours: entry.openingHours,
        tribeTip: entry.tribeTip,
        matchedCurated: entry,
      };
    }
  }

  const destId = inferDestinationIdFromText(haystack);
  const center = DESTINATION_COORDS[destId] || DESTINATION_COORDS.hampi;

  // Deterministic offset inside ~2.2km radius based on title hash
  let hash = 0;
  for (let i = 0; i < query.length; i++) {
    hash = (hash * 31 + query.charCodeAt(i)) % 9973;
  }
  const angle = ((hash % 360) * Math.PI) / 180;
  const radiusDeg = 0.004 + ((hash % 17) / 17) * 0.014;

  return {
    lat: Number((center.lat + Math.sin(angle) * radiusDeg).toFixed(5)),
    lng: Number((center.lng + Math.cos(angle) * radiusDeg).toFixed(5)),
    openingHours: '09:00 AM – 06:00 PM',
    tribeTip: `Arrive early around ${destinationHint || 'the main gate'} for calm exploration.`,
  };
}
