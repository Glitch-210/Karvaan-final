import {
  ArchetypeDefinition,
  ArchetypeName,
  AxisScores,
  BudgetTier,
  ChecklistItem,
  Destination,
  ItineraryDay,
  QuizQuestion,
  SavedItinerary,
} from '../types/karvaan';

export const GENERATED_IMAGES = {
  spiti: '/src/assets/images/spiti_valley_monastery_1796721663002.jpg',
  hampi: '/src/assets/images/hampi_granite_ruins_1796721664404.jpg',
  kerala: '/src/assets/images/kerala_backwaters_boat_1796721677740.jpg',
  ziro: '/src/assets/images/ziro_valley_terraces_1796721664863.jpg',
  gokarna: '/src/assets/images/gokarna_om_beach_1796721665113.jpg',
  udaipur: '/src/assets/images/udaipur_lake_palace_1796721664487.jpg',
  jaipur: '/src/assets/images/jaipur_hawa_mahal_1797838383157.jpg',
  varanasi: '/src/assets/images/varanasi_ganga_ghats_1797838384815.jpg',
  rishikesh: '/src/assets/images/rishikesh_ganga_valley_1797838386458.jpg',
  kochi: '/src/assets/images/kochi_chinese_nets_1797838386533.jpg',
};

export const ARCHETYPES: Record<ArchetypeName, ArchetypeDefinition> = {
  'Culture Cartographer': {
    name: 'Culture Cartographer',
    emoji: '🧭',
    tagline:
      'You trace the soul of a place through its living heritage, hidden alleys, and untold stories.',
    scores: [0.7, 0.7, 0.6, 0.65, 0.95],
  },
  'Solitude Seeker': {
    name: 'Solitude Seeker',
    emoji: '🏔️',
    tagline:
      'You chase quiet valleys, star-filled passes, and slow mornings far from crowded circuits.',
    scores: [0.45, 0.25, 0.65, 0.95, 0.6],
  },
  'Adrenaline Nomad': {
    name: 'Adrenaline Nomad',
    emoji: '🥾',
    tagline:
      'You come alive on high-altitude trails, river crossings, and sunrise ridge climbs.',
    scores: [0.98, 0.75, 0.55, 0.9, 0.45],
  },
  'Slow Wanderer': {
    name: 'Slow Wanderer',
    emoji: '🍵',
    tagline:
      'You measure trips in unhurried conversations, golden-hour porches, and gentle detours.',
    scores: [0.4, 0.5, 0.7, 0.85, 0.75],
  },
  'Social Explorer': {
    name: 'Social Explorer',
    emoji: '🔥',
    tagline:
      'You thrive on communal hostel bonfires, local festivals, and spontaneous group journeys.',
    scores: [0.75, 0.98, 0.75, 0.55, 0.7],
  },
  'Luxury Escapist': {
    name: 'Luxury Escapist',
    emoji: '✨',
    tagline:
      'You gravitate toward heritage havelis, restorative spa retreats, and seamless comfort.',
    scores: [0.35, 0.6, 0.2, 0.65, 0.7],
  },
  'Flavour Pilgrim': {
    name: 'Flavour Pilgrim',
    emoji: '🍛',
    tagline:
      'Your map is drawn in heirloom spice kitchens, midnight chai stalls, and regional thalis.',
    scores: [0.55, 0.85, 0.65, 0.45, 0.9],
  },
  'Surprise Me': {
    name: 'Surprise Me',
    emoji: '🎲',
    tagline:
      'You blend spontaneity with curiosity—equally happy in mountain monasteries or coastal shacks.',
    scores: [0.85, 0.8, 0.7, 0.8, 0.85],
  },
};

export const ARCHETYPE_LIST: ArchetypeName[] = [
  'Solitude Seeker',
  'Culture Cartographer',
  'Adrenaline Nomad',
  'Slow Wanderer',
  'Social Explorer',
  'Luxury Escapist',
  'Surprise Me',
  'Flavour Pilgrim',
];

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 1,
    prompt: 'Which view makes you book a ticket on the spot?',
    options: [
      {
        id: 'q1_a',
        emoji: '🏛️',
        title: 'Ancient carved stone & stepwells',
        subtitle: 'Centuries of craftsmanship bathed in amber light',
        scores: [0.6, 0.55, 0.6, 0.5, 0.95],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q1_b',
        emoji: '🏔️',
        title: 'Misty high-altitude mountain pass',
        subtitle: 'Prayer flags fluttering over silent river valleys',
        scores: [0.85, 0.3, 0.6, 0.95, 0.65],
        archetypeBoost: 'Solitude Seeker',
      },
      {
        id: 'q1_c',
        emoji: '🌴',
        title: 'Calm emerald backwaters & palms',
        subtitle: 'Wooden houseboats drifting past quiet villages',
        scores: [0.35, 0.45, 0.5, 0.85, 0.7],
        archetypeBoost: 'Slow Wanderer',
      },
      {
        id: 'q1_d',
        emoji: '🌊',
        title: 'Sunlit cove & cliffside shack',
        subtitle: 'Barefoot sunsets with guitar circles and salt air',
        scores: [0.7, 0.9, 0.75, 0.8, 0.5],
        archetypeBoost: 'Social Explorer',
      },
    ],
  },
  {
    id: 2,
    prompt: 'What is your ideal rhythm for a 5-day escape?',
    options: [
      {
        id: 'q2_a',
        emoji: '🗺️',
        title: 'Deep-dive heritage trails',
        subtitle: 'Museums, temple precincts, and local storytellers',
        scores: [0.65, 0.6, 0.6, 0.55, 0.95],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q2_b',
        emoji: '🥾',
        title: 'Pack light, summit two ridges',
        subtitle: 'Dirt trails, coracle crossings, and steep climbs',
        scores: [0.98, 0.65, 0.6, 0.92, 0.45],
        archetypeBoost: 'Adrenaline Nomad',
      },
      {
        id: 'q2_c',
        emoji: '🛋️',
        title: 'Two highlights max, lots of pause',
        subtitle: 'Hammocks, afternoon naps, and unhurried sunsets',
        scores: [0.3, 0.45, 0.55, 0.8, 0.65],
        archetypeBoost: 'Slow Wanderer',
      },
      {
        id: 'q2_d',
        emoji: '🎲',
        title: 'Leave half the days unplanned',
        subtitle: 'Follow tips from locals we meet on the road',
        scores: [0.8, 0.85, 0.7, 0.75, 0.8],
        archetypeBoost: 'Surprise Me',
      },
    ],
  },
  {
    id: 3,
    prompt: 'How do you like your mornings on a trip?',
    options: [
      {
        id: 'q3_a',
        emoji: '🏔️',
        title: 'Sunrise trek before anyone wakes',
        subtitle: 'Crisp mountain air & golden hour views',
        scores: [0.95, 0.45, 0.65, 0.95, 0.55],
        archetypeBoost: 'Adrenaline Nomad',
      },
      {
        id: 'q3_b',
        emoji: '☕',
        title: 'Slow chai on a quiet balcony',
        subtitle: 'Unrushed sips with a view & a good book',
        scores: [0.4, 0.4, 0.65, 0.85, 0.8],
        archetypeBoost: 'Slow Wanderer',
      },
      {
        id: 'q3_c',
        emoji: '🥟',
        title: 'Local street breakfast hunt',
        subtitle: 'Hot kachoris, filter kaapi & bustling lanes',
        scores: [0.6, 0.85, 0.75, 0.45, 0.9],
        archetypeBoost: 'Flavour Pilgrim',
      },
      {
        id: 'q3_d',
        emoji: '😴',
        title: 'Sleep in, zero schedule',
        subtitle: 'No alarms—vacation starts when I wake up',
        scores: [0.35, 0.6, 0.4, 0.65, 0.6],
        archetypeBoost: 'Luxury Escapist',
      },
    ],
  },
  {
    id: 4,
    prompt: 'Pick the stay that feels most like home on the road:',
    options: [
      {
        id: 'q4_a',
        emoji: '🏕️',
        title: 'Social hostel with rooftop jams',
        subtitle: 'Shared dinners, board games, and instant travel crew',
        scores: [0.75, 0.98, 0.85, 0.6, 0.65],
        archetypeBoost: 'Social Explorer',
      },
      {
        id: 'q4_b',
        emoji: '🏡',
        title: 'Family-run bamboo or mud homestay',
        subtitle: 'Home-cooked meals and stories around the hearth',
        scores: [0.55, 0.6, 0.8, 0.8, 0.92],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q4_c',
        emoji: '🏰',
        title: 'Heritage courtyard boutique stay',
        subtitle: 'Sandstone arches, plunge pool, and crisp linen',
        scores: [0.3, 0.55, 0.2, 0.6, 0.8],
        archetypeBoost: 'Luxury Escapist',
      },
      {
        id: 'q4_d',
        emoji: '🌲',
        title: 'Off-grid pine cabin by a stream',
        subtitle: 'Zero traffic, faint Wi-Fi, pure forest stillness',
        scores: [0.6, 0.25, 0.65, 0.98, 0.55],
        archetypeBoost: 'Solitude Seeker',
      },
    ],
  },
  {
    id: 5,
    prompt: 'What kind of meal defines a destination for you?',
    options: [
      {
        id: 'q5_a',
        emoji: '🍛',
        title: 'Banana-leaf thali in a hidden lane',
        subtitle: 'Six chutneys, regional staples, zero English menu',
        scores: [0.55, 0.8, 0.8, 0.5, 0.95],
        archetypeBoost: 'Flavour Pilgrim',
      },
      {
        id: 'q5_b',
        emoji: '🍜',
        title: 'Steaming thukpa at a mountain dhaba',
        subtitle: 'Simple, hot, and earned after a cold ride',
        scores: [0.85, 0.6, 0.85, 0.85, 0.65],
        archetypeBoost: 'Adrenaline Nomad',
      },
      {
        id: 'q5_c',
        emoji: '🕯️',
        title: 'Candlelit courtyard tasting menu',
        subtitle: 'Heirloom recipes plated overlooking a lake',
        scores: [0.3, 0.65, 0.2, 0.55, 0.8],
        archetypeBoost: 'Luxury Escapist',
      },
      {
        id: 'q5_d',
        emoji: '🫓',
        title: 'Sourdough & cold brew by paddy fields',
        subtitle: 'Laid-back riverside cafe with indie playlists',
        scores: [0.5, 0.8, 0.6, 0.75, 0.7],
        archetypeBoost: 'Slow Wanderer',
      },
    ],
  },
  {
    id: 6,
    prompt: 'How do you prefer to get around once you arrive?',
    options: [
      {
        id: 'q6_a',
        emoji: '🛵',
        title: 'Rent a scooter at dawn',
        subtitle: 'Wind in your face, stopping at every chai bend',
        scores: [0.85, 0.7, 0.8, 0.85, 0.7],
        archetypeBoost: 'Surprise Me',
      },
      {
        id: 'q6_b',
        emoji: '🚶',
        title: 'Guided heritage walk on foot',
        subtitle: 'Noticing inscriptions, frescoes, and bazaar rhythms',
        scores: [0.5, 0.7, 0.7, 0.55, 0.98],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q6_c',
        emoji: '🚙',
        title: 'Private cab with curated stops',
        subtitle: 'Effortless transitions and climate-controlled comfort',
        scores: [0.35, 0.55, 0.25, 0.65, 0.7],
        archetypeBoost: 'Luxury Escapist',
      },
      {
        id: 'q6_d',
        emoji: '🚌',
        title: 'Local bus + shared sumo with hikers',
        subtitle: 'Unpredictable, scenic, and easy on the wallet',
        scores: [0.85, 0.85, 0.95, 0.85, 0.65],
        archetypeBoost: 'Social Explorer',
      },
    ],
  },
  {
    id: 7,
    prompt: 'When unexpected rain ruins your afternoon plan, you...',
    options: [
      {
        id: 'q7_a',
        emoji: '🏛️',
        title: 'Duck into an archive or local museum',
        subtitle: 'Turn the detour into a deep cultural dive',
        scores: [0.5, 0.55, 0.65, 0.5, 0.95],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q7_b',
        emoji: '🍵',
        title: 'Order pakoras and watch the downpour',
        subtitle: 'Best excuse to do absolutely nothing for two hours',
        scores: [0.35, 0.5, 0.7, 0.85, 0.75],
        archetypeBoost: 'Slow Wanderer',
      },
      {
        id: 'q7_c',
        emoji: '🥾',
        title: 'Pull on a poncho and hike anyway',
        subtitle: 'Misty waterfalls and zero crowds on the trail',
        scores: [0.95, 0.6, 0.7, 0.95, 0.5],
        archetypeBoost: 'Adrenaline Nomad',
      },
      {
        id: 'q7_d',
        emoji: '🎲',
        title: 'Host a card game or cooking session',
        subtitle: 'Gather fellow travellers and improvise the evening',
        scores: [0.65, 0.95, 0.75, 0.5, 0.75],
        archetypeBoost: 'Social Explorer',
      },
    ],
  },
  {
    id: 8,
    prompt: 'What is your sweet spot for daily travel spending?',
    options: [
      {
        id: 'q8_a',
        emoji: '🎒',
        title: 'Lean & resourceful (₹1,500–₹2,200/day)',
        subtitle: 'Dorm beds, street eats, and local buses',
        scores: [0.75, 0.85, 0.98, 0.75, 0.75],
        archetypeBoost: 'Social Explorer',
      },
      {
        id: 'q8_b',
        emoji: '⚖️',
        title: 'Balanced comfort (₹3,200–₹4,500/day)',
        subtitle: 'Boutique guesthouses, scooter rentals, great cafes',
        scores: [0.65, 0.65, 0.65, 0.75, 0.85],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q8_c',
        emoji: '✨',
        title: 'Restorative splurge (₹8,000+/day)',
        subtitle: 'Palace stays, private guides, and curated dining',
        scores: [0.35, 0.55, 0.15, 0.65, 0.75],
        archetypeBoost: 'Luxury Escapist',
      },
      {
        id: 'q8_d',
        emoji: '🌿',
        title: 'Spend on experiences, save on fluff',
        subtitle: 'Simple rooms, but never skip a local chef or trek guide',
        scores: [0.75, 0.6, 0.7, 0.85, 0.85],
        archetypeBoost: 'Flavour Pilgrim',
      },
    ],
  },
  {
    id: 9,
    prompt: 'Which evening vibe sounds unforgettable?',
    options: [
      {
        id: 'q9_a',
        emoji: '🌌',
        title: 'Stargazing at 13,000 ft in silence',
        subtitle: 'Milky Way arching over a silent valley',
        scores: [0.75, 0.2, 0.65, 0.98, 0.6],
        archetypeBoost: 'Solitude Seeker',
      },
      {
        id: 'q9_b',
        emoji: '🪔',
        title: 'Evening aarti & temple bells by the ghats',
        subtitle: 'Oil lamps drifting across ancient stone steps',
        scores: [0.45, 0.7, 0.7, 0.6, 0.98],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q9_c',
        emoji: '🎸',
        title: 'Acoustic music & chai on a cliff cafe',
        subtitle: 'New friends trading routes from Ladakh to Goa',
        scores: [0.65, 0.95, 0.75, 0.75, 0.65],
        archetypeBoost: 'Social Explorer',
      },
      {
        id: 'q9_d',
        emoji: '🍲',
        title: 'Night market crawl with a local host',
        subtitle: 'Smoky skewers, jalebis, and spice-market chatter',
        scores: [0.6, 0.85, 0.7, 0.45, 0.92],
        archetypeBoost: 'Flavour Pilgrim',
      },
    ],
  },
  {
    id: 10,
    prompt: 'What souvenir do you actually bring home?',
    options: [
      {
        id: 'q10_a',
        emoji: '📓',
        title: 'Sketches, postcards & handloom textiles',
        subtitle: 'Tactile craft pieces with an artisan story',
        scores: [0.5, 0.6, 0.6, 0.6, 0.98],
        archetypeBoost: 'Culture Cartographer',
      },
      {
        id: 'q10_b',
        emoji: '🌶️',
        title: 'Estate spices, wild honey & tea leaves',
        subtitle: 'Flavours that turn Sunday mornings into a trip',
        scores: [0.5, 0.75, 0.65, 0.7, 0.9],
        archetypeBoost: 'Flavour Pilgrim',
      },
      {
        id: 'q10_c',
        emoji: '📷',
        title: 'Golden-hour film frames & trail dust',
        subtitle: 'Proof of high passes and quiet dawns',
        scores: [0.9, 0.4, 0.7, 0.98, 0.6],
        archetypeBoost: 'Solitude Seeker',
      },
      {
        id: 'q10_d',
        emoji: '🤝',
        title: 'A WhatsApp group that stays alive',
        subtitle: 'Strangers who became your next travel tribe',
        scores: [0.7, 0.98, 0.75, 0.65, 0.75],
        archetypeBoost: 'Social Explorer',
      },
    ],
  },
];

export const DESTINATIONS: Destination[] = [
  {
    id: 'hampi',
    name: 'Hampi',
    state: 'Karnataka',
    region: 'Deccan',
    subtitle: 'Karnataka • UNESCO Heritage',
    description:
      'Surreal boulder landscapes, ancient temple ruins & riverside cafes.',
    heroImage: GENERATED_IMAGES.hampi,
    carouselTagline: 'Timeless boulder landscapes & sacred ruins',
    carouselIcon: 'temple_hindu',
    weather: '28°C Sunny',
    weatherIcon: 'wb_sunny',
    defaultDays: 5,
    dailyBudget: { Save: 1800, Balanced: 3500, Splurge: 8500 },
    vibes: ['Hidden Gems', 'Spiritual Circuit', 'No Alcohol'],
    axes: [0.72, 0.74, 0.78, 0.72, 0.96],
    localIntel:
      'Rent a moped early (₹400/day) to beat the 11 AM heat. Coracle boats across the Tungabhadra stop at 5:30 PM sharp.',
    highlights: {
      spots: [
        {
          id: 'vittala',
          category: 'Heritage',
          title: 'Vittala Temple',
          subtitle: 'Musical pillars & stone chariot',
          image:
            'https://lh3.googleusercontent.com/aida-public/AB6AXuA3BmATqsxB_PsnEcCMbeKKFxGq6b7BG_2FMPviRnrKj2kOx8ibt_TBkzeWm_dCeJ14TgJmYrCk0Twbc8S-pvK5AlAKEeP2o8ZAbApGc-clmi3mzAkr-vAq8N2HmK6mE5-B8sQ1GUOWV1hZ_zwz-C4GNMJeH-rchWC81ESTwN_FkBzDKBisN4rJE1nShJnNWl6VtyOPVBz-3Z8qW5m62PGxC0LZTNwe1J-f2buGpF24',
        },
        {
          id: 'matanga',
          category: 'Viewpoint',
          title: 'Matanga Hill',
          subtitle: '360° sunrise trek',
          image:
            'https://lh3.googleusercontent.com/aida-public/AB6AXuDM84s7LIfyZj9gs6X2do1wkW3MuhwLyMEu78xsV29FXdJ8wMKbigbVUf-dG1mWT3HWsQ_7ZYblo0ByajEblNMUoBVCMgBGOZ0PE7buUJugiZoBrDAJsSls-IiomrRHbK43rbM_2G2lfXRMEcvnB5rr9iR3caNpYkK8GQW1_jL2XsjSAYgy7duYR-ZkwYgZ8LdTn54r27jih26nA54SRrhIicl1PuAbqyO-gRRWKQWZ',
        },
      ],
      food: [
        {
          id: 'mango-tree',
          category: 'Local',
          title: 'Mango Tree Cafe',
          subtitle: 'Riverside thalis & chai',
          image:
            'https://lh3.googleusercontent.com/aida-public/AB6AXuBCm7LmkWKq3B6DRTh4faU33pIkrpHoVmbZYlTYoRcWJw07hs6NvQnZfxcT1iL4rDRlMFO15T0ovauTrMOAFOlQqn-tkgmSX7uF2iW-UmM1l458wbm_FWfcRAvYm__eVCw4se6QEI1htQNPu9p8Dr5lOi4Hqs6Fx5M0FU--_vr-b_3yIREWRdIGJgIP9zhbEOXonT2dP_9htr18lIAD9lOydpNdNtkxrSm6D7DJ5K-w',
        },
        {
          id: 'laughing-buddha',
          category: 'Cafe',
          title: 'Laughing Buddha',
          subtitle: 'Paddy field views',
          image:
            'https://lh3.googleusercontent.com/aida-public/AB6AXuD-ggtvi88UV5s4C0zMH89AcKIMAlgAyAE5_3WSQfqJBc_TEOW_hfY3r7wNsOC5WllPP2ut6clNqb6ECdr1gA6HDvED10dMa-CbdTjVw_KMA-MCUQFuoi6ZSImmo3zC5n8WhTzJfuxtspnBo5pfeIJsPDZXnyz4IziRW-9sUbczWSJkMrthwf3mAhCdAhhCRMKFJJcH0LFXZrjOC5Bq6aBnd39iWLa6M4408bjyxPe8',
        },
      ],
      stays: [
        {
          id: 'evolve-back',
          category: 'Boutique',
          title: 'Evolve Back',
          subtitle: 'Palace-inspired luxury',
          image:
            'https://lh3.googleusercontent.com/aida-public/AB6AXuDxswRY9GeB0BPc34KZJdKw4FTQMJj3hbU9RwD8ZtXUfkEKDjCs3nRkfjbV-iiXtcrSTofwMw3iXswE5IM2WghW_Uh6QhBMfq9s3jqjOh1wuNghGecIvbaNsCfQlN2mm64Pf3pKQSgqWvPSLxFHnfzRKexeDsQqpQbl4JdCgI9kn_w66fMCxH3o2B15oD3KqaNmv5RMa7X6S9W8Miu6E6Ih5QqPU7QZRXrC4Z8YPLuD',
        },
        {
          id: 'zostel-hampi',
          category: 'Social',
          title: 'Zostel Hampi',
          subtitle: 'Chill community vibe',
          image:
            'https://lh3.googleusercontent.com/aida-public/AB6AXuAvY9rWvyYtMMHaDAkAUIGKZWgG_REDxV9S1QTfj8mm9ukJvPl2SdtAjXSXTl_h1e0HIteYCTvMNw_b2mqAPuF8WnpCVgk9kUsTZw4w-99ZKsb27kutTdgNY2dQZSq0EioFEEjiI47O6Kpsr8dGUbZqaOImAHCHUJS8mogk4NWvw4gTh8i--6LwChLxNy6l3fSvZxZlI4PQ0nhAa3GKpm9fOufsRZqCzG65Gyq8n6xZ',
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Royal & Sacred Core',
        stops: [
          {
            id: 'h-1-1',
            time: '06:30 AM',
            title: 'Virupaksha Sunrise & Hemakuta',
            duration: '2h',
            cost: 500,
            tags: ['Heritage', 'Calm'],
            image: GENERATED_IMAGES.hampi,
            indoor: false,
          },
          {
            id: 'h-1-2',
            time: '09:30 AM',
            title: 'Mango Tree Riverside Breakfast',
            duration: '1.5h',
            cost: 650,
            tags: ['Local Eats'],
            indoor: true,
          },
          {
            id: 'h-1-3',
            time: '04:00 PM',
            title: 'Vittala Temple & Stone Chariot',
            duration: '2h',
            cost: 800,
            tags: ['Architecture', 'Must-See'],
            indoor: false,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Tungabhadra & Hippie Island',
        stops: [
          {
            id: 'h-2-1',
            time: '06:00 AM',
            title: 'Matanga Hill 360° Sunrise Climb',
            duration: '2h',
            cost: 200,
            tags: ['Viewpoint', 'Trek'],
            indoor: false,
          },
          {
            id: 'h-2-2',
            time: '10:30 AM',
            title: 'Coracle Ferry & Sanapur Lake',
            duration: '2.5h',
            cost: 750,
            tags: ['River', 'Adventure'],
            indoor: false,
          },
          {
            id: 'h-2-3',
            time: '01:30 PM',
            title: 'Laughing Buddha Paddy Lunch',
            duration: '1.5h',
            cost: 900,
            tags: ['Cafe', 'Slow'],
            indoor: true,
          },
        ],
      },
      {
        dayNumber: 3,
        title: 'Zenana Enclosure & Royal Baths',
        stops: [
          {
            id: 'h-3-1',
            time: '07:30 AM',
            title: 'Lotus Mahal & Elephant Stables',
            duration: '2h',
            cost: 600,
            tags: ['Architecture'],
            indoor: false,
          },
          {
            id: 'h-3-2',
            time: '11:00 AM',
            title: 'Queen’s Bath & Pushkarani Stepwell',
            duration: '1.5h',
            cost: 300,
            tags: ['Heritage'],
            indoor: false,
          },
          {
            id: 'h-3-3',
            time: '04:30 PM',
            title: 'Sunset Bouldering at Anjanadri',
            duration: '2h',
            cost: 450,
            tags: ['Sunset', 'Climb'],
            indoor: false,
          },
        ],
      },
      {
        dayNumber: 4,
        title: 'Anegundi Village Craft Trail',
        stops: [
          {
            id: 'h-4-1',
            time: '08:00 AM',
            title: 'Banana-Fibre Craft Co-op',
            duration: '2h',
            cost: 550,
            tags: ['Artisan', 'Indoor'],
            indoor: true,
          },
          {
            id: 'h-4-2',
            time: '12:30 PM',
            title: 'Anegundi Courtyard Home Thali',
            duration: '1.5h',
            cost: 700,
            tags: ['Local Eats'],
            indoor: true,
          },
        ],
      },
      {
        dayNumber: 5,
        title: 'Slow Riverside Farewell',
        stops: [
          {
            id: 'h-5-1',
            time: '08:00 AM',
            title: 'Tungabhadra Ghats Sketch Walk',
            duration: '1.5h',
            cost: 300,
            tags: ['Calm', 'Culture'],
            indoor: false,
          },
          {
            id: 'h-5-2',
            time: '11:00 AM',
            title: 'Filter Kaapi & Souvenir Bazaar',
            duration: '2h',
            cost: 950,
            tags: ['Shopping', 'Cafe'],
            indoor: true,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-hampi-museum',
        title: 'Archaeological Museum, Kamalapur',
        category: 'Museum',
        matchPercent: 96,
        indoor: true,
        costDelta: -300,
        newCost: 500,
        duration: '2h',
        reason: 'Sheltered Vijayanagara sculpture galleries & scale site model',
        disruptions: ['Rain', 'Closed', 'Other'],
      },
      {
        id: 'res-hampi-craft',
        title: 'Kishkinda Trust Craft Workshop',
        category: 'Artisan Studio',
        matchPercent: 92,
        indoor: true,
        costDelta: -150,
        newCost: 500,
        duration: '1.5h',
        reason: 'Hands-on banana fibre weaving under a covered courtyard',
        disruptions: ['Rain', 'Late', 'Other'],
      },
      {
        id: 'res-hampi-chai',
        title: 'Hampi Bazaar Covered Chai & Book Nook',
        category: 'Slow Cafe',
        matchPercent: 89,
        indoor: true,
        costDelta: -250,
        newCost: 400,
        duration: '1.5h',
        reason: 'Zero wait time, local filter kaapi & dry terrace seating',
        disruptions: ['Late', 'Rain', 'Closed'],
      },
    ],
  },
  {
    id: 'ziro',
    name: 'Ziro Valley',
    state: 'Arunachal Pradesh',
    region: 'Northeast',
    subtitle: 'Arunachal Pradesh • Apatani Plateau',
    description:
      'Emerald pine hills, terraced wet-rice farms & living Apatani heritage.',
    heroImage: GENERATED_IMAGES.ziro,
    carouselTagline: 'Emerald rice terraces & pine-clad valleys',
    carouselIcon: 'forest',
    weather: '22°C Clear',
    weatherIcon: 'wb_sunny',
    defaultDays: 4,
    dailyBudget: { Save: 2400, Balanced: 4600, Splurge: 9800 },
    vibes: ['Hidden Gems', 'Nature Immersion', 'No Alcohol'],
    axes: [0.72, 0.58, 0.66, 0.96, 0.9],
    localIntel:
      'Carry an Inner Line Permit (ILP) printed in advance. Mobile data drops in outer bamboo groves—save offline maps before leaving Hapoli.',
    highlights: {
      spots: [
        {
          id: 'hong-village',
          category: 'Heritage',
          title: 'Hong Village Walk',
          subtitle: 'Traditional bamboo stilt homes',
          image: GENERATED_IMAGES.ziro,
        },
        {
          id: 'talley-valley',
          category: 'Nature',
          title: 'Talley Valley Reserve',
          subtitle: 'Cloud-forest orchids & trails',
          image: GENERATED_IMAGES.ziro,
        },
      ],
      food: [
        {
          id: 'bamboo-shoot',
          category: 'Local',
          title: 'Apatani Hearth Kitchen',
          subtitle: 'Smoked herbs & bamboo shoots',
          image: GENERATED_IMAGES.ziro,
        },
        {
          id: 'hapoli-tea',
          category: 'Cafe',
          title: 'Pine Ridge Tea Room',
          subtitle: 'Arunachal orthodox leaf & millet',
          image: GENERATED_IMAGES.ziro,
        },
      ],
      stays: [
        {
          id: 'siiro-homestay',
          category: 'Homestay',
          title: 'Siiro Bamboo Lodge',
          subtitle: 'Warm hearth & paddy views',
          image: GENERATED_IMAGES.ziro,
        },
        {
          id: 'kiile-pakho',
          category: 'Boutique',
          title: 'Kiile Pakho Retreat',
          subtitle: 'Wooden cottages in pine mist',
          image: GENERATED_IMAGES.ziro,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Apatani Rice Terraces & Hong',
        stops: [
          {
            id: 'z-1-1',
            time: '07:00 AM',
            title: 'Sunrise Walk Across Hong Terraces',
            duration: '2h',
            cost: 400,
            tags: ['Heritage', 'Nature'],
            image: GENERATED_IMAGES.ziro,
            indoor: false,
          },
          {
            id: 'z-1-2',
            time: '11:00 AM',
            title: 'Apatani Bamboo Hearth Lunch',
            duration: '1.5h',
            cost: 750,
            tags: ['Local Eats'],
            indoor: true,
          },
          {
            id: 'z-1-3',
            time: '03:30 PM',
            title: 'Kile Pakho Ridge Golden Hour',
            duration: '2h',
            cost: 300,
            tags: ['Viewpoint'],
            indoor: false,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Talley Valley Cloud Forest',
        stops: [
          {
            id: 'z-2-1',
            time: '07:30 AM',
            title: 'Guided Orchid & Pine Trail',
            duration: '3.5h',
            cost: 1400,
            tags: ['Trek', 'Nature'],
            indoor: false,
          },
          {
            id: 'z-2-2',
            time: '01:00 PM',
            title: 'Stream-side Millet Picnic',
            duration: '1.5h',
            cost: 600,
            tags: ['Slow'],
            indoor: false,
          },
        ],
      },
      {
        dayNumber: 3,
        title: 'Hapoli Craft & Naara Aaba',
        stops: [
          {
            id: 'z-3-1',
            time: '09:00 AM',
            title: 'District Museum & Weaving Looms',
            duration: '2h',
            cost: 350,
            tags: ['Culture', 'Indoor'],
            indoor: true,
          },
          {
            id: 'z-3-2',
            time: '02:00 PM',
            title: 'Kiwi Orchard & Valley Tea Walk',
            duration: '2h',
            cost: 650,
            tags: ['Local'],
            indoor: false,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-ziro-museum',
        title: 'Ziro Heritage & Textile Archive',
        category: 'Museum',
        matchPercent: 95,
        indoor: true,
        costDelta: -200,
        newCost: 250,
        duration: '1.5h',
        reason: 'Warm indoor weaving showcase during highland showers',
        disruptions: ['Rain', 'Closed', 'Other'],
      },
      {
        id: 'res-ziro-hearth',
        title: 'Hearthside Bamboo Cooking Session',
        category: 'Culinary',
        matchPercent: 93,
        indoor: true,
        costDelta: 150,
        newCost: 850,
        duration: '2h',
        reason: 'Cook smoked fern & rice cakes inside an Apatani kitchen',
        disruptions: ['Rain', 'Late', 'Other'],
      },
    ],
  },
  {
    id: 'gokarna',
    name: 'Gokarna',
    state: 'Karnataka',
    region: 'Konkan Coast',
    subtitle: 'Karnataka • Konkan Headlands',
    description:
      'Crescent beaches linked by cliffside footpaths, sacred lanes & coastal cafes.',
    heroImage: GENERATED_IMAGES.gokarna,
    carouselTagline: 'Turquoise coves & cliffside trails',
    carouselIcon: 'beach_access',
    weather: '27°C Breeze',
    weatherIcon: 'partly_cloudy_day',
    defaultDays: 3,
    dailyBudget: { Save: 2100, Balanced: 4200, Splurge: 9000 },
    vibes: ['Hidden Gems', 'Nature Immersion', 'Spiritual Circuit'],
    axes: [0.76, 0.86, 0.72, 0.88, 0.7],
    localIntel:
      'Start the 5-beach cliff walk at 6:45 AM with 2L of water. Auto-rickshaws from Kudle back to town double rates after 8 PM—agree on fare upfront.',
    highlights: {
      spots: [
        {
          id: 'om-beach',
          category: 'Coast',
          title: 'Om & Half Moon Trail',
          subtitle: 'Scenic headland footpath',
          image: GENERATED_IMAGES.gokarna,
        },
        {
          id: 'mahabaleshwar',
          category: 'Temple',
          title: 'Car Street & Koti Tirtha',
          subtitle: 'Quiet granite temple tank',
          image: GENERATED_IMAGES.gokarna,
        },
      ],
      food: [
        {
          id: 'namaste-cafe',
          category: 'Cafe',
          title: 'Namaste Cliff Shack',
          subtitle: 'Shakshuka & coastal plates',
          image: GENERATED_IMAGES.gokarna,
        },
        {
          id: 'prema-tiffin',
          category: 'Local',
          title: 'Car Street Tiffin Room',
          subtitle: 'Neer dosa & filter coffee',
          image: GENERATED_IMAGES.gokarna,
        },
      ],
      stays: [
        {
          id: 'swaSwara',
          category: 'Wellness',
          title: 'SwaSwara Eco Retreat',
          subtitle: 'Earth-toned villas by Om Beach',
          image: GENERATED_IMAGES.gokarna,
        },
        {
          id: 'zostel-gokarna',
          category: 'Social',
          title: 'Zostel Cliffside',
          subtitle: 'Ocean-view hammocks',
          image: GENERATED_IMAGES.gokarna,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Five-Beach Cliff Trail',
        stops: [
          {
            id: 'g-1-1',
            time: '06:45 AM',
            title: 'Kudle to Paradise Cove Cliff Walk',
            duration: '3h',
            cost: 300,
            tags: ['Trek', 'Coast'],
            image: GENERATED_IMAGES.gokarna,
            indoor: false,
          },
          {
            id: 'g-1-2',
            time: '11:30 AM',
            title: 'Om Beach Hammock Brunch',
            duration: '2h',
            cost: 850,
            tags: ['Cafe', 'Slow'],
            indoor: true,
          },
          {
            id: 'g-1-3',
            time: '05:00 PM',
            title: 'Sunset Kayaking off Om Headland',
            duration: '1.5h',
            cost: 900,
            tags: ['Adventure', 'Sunset'],
            indoor: false,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Koti Tirtha & Honnavar Mangroves',
        stops: [
          {
            id: 'g-2-1',
            time: '07:30 AM',
            title: 'Old Gokarna Lanes & Temple Tank',
            duration: '2h',
            cost: 250,
            tags: ['Culture'],
            indoor: false,
          },
          {
            id: 'g-2-2',
            time: '03:30 PM',
            title: 'Sharavathi Mangrove Boardwalk',
            duration: '2.5h',
            cost: 700,
            tags: ['Nature'],
            indoor: false,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-gokarna-pottery',
        title: 'Kudle Sound & Clay Studio',
        category: 'Workshop',
        matchPercent: 94,
        indoor: true,
        costDelta: -100,
        newCost: 750,
        duration: '2h',
        reason: 'Ocean-breeze covered studio when midday heat or rain hits',
        disruptions: ['Rain', 'Closed', 'Other'],
      },
      {
        id: 'res-gokarna-tiffin',
        title: 'Car Street Heritage Tiffin Tasting',
        category: 'Local Eats',
        matchPercent: 91,
        indoor: true,
        costDelta: -450,
        newCost: 400,
        duration: '1.5h',
        reason: 'Always open, zero cliff climbing, authentic Konkani snacks',
        disruptions: ['Late', 'Rain', 'Closed'],
      },
    ],
  },
  {
    id: 'spiti',
    name: 'Spiti Valley',
    state: 'Himachal Pradesh',
    region: 'Himalayas',
    subtitle: 'Himachal Pradesh • Cold Desert',
    description:
      'High-altitude monasteries, fossil-rich plateaus & starlit Himalayan passes.',
    heroImage: GENERATED_IMAGES.spiti,
    carouselTagline: 'High-altitude monasteries & starlit passes',
    carouselIcon: 'landscape',
    weather: '11°C Crisp',
    weatherIcon: 'ac_unit',
    defaultDays: 6,
    dailyBudget: { Save: 2800, Balanced: 4500, Splurge: 9500 },
    vibes: ['Hidden Gems', 'Spiritual Circuit', 'Nature Immersion', 'No Alcohol'],
    axes: [0.92, 0.42, 0.62, 0.98, 0.86],
    localIntel:
      'Spend your first 24 hours hydrating in Kaza to acclimatize to 12,500 ft. BSNL and Jio have the most reliable signal in Kibber & Langza.',
    highlights: {
      spots: [
        {
          id: 'key-monastery',
          category: 'Monastery',
          title: 'Key Gompa',
          subtitle: 'Thousand-year hilltop sanctuary',
          image: GENERATED_IMAGES.spiti,
        },
        {
          id: 'chicham',
          category: 'Viewpoint',
          title: 'Chicham Bridge',
          subtitle: 'Asia’s highest canyon span',
          image: GENERATED_IMAGES.spiti,
        },
      ],
      food: [
        {
          id: 'sol-cafe',
          category: 'Cafe',
          title: 'The Himalayan Cafe',
          subtitle: 'Sea-buckthorn tea & yak cheese',
          image: GENERATED_IMAGES.spiti,
        },
        {
          id: 'kaza-kitchen',
          category: 'Local',
          title: 'Taste of Spiti',
          subtitle: 'Hand-pulled thukpa & momos',
          image: GENERATED_IMAGES.spiti,
        },
      ],
      stays: [
        {
          id: 'langza-home',
          category: 'Homestay',
          title: 'Langza Mud Homestay',
          subtitle: 'Fossil valley & warm bukhari',
          image: GENERATED_IMAGES.spiti,
        },
        {
          id: 'spiti-sarai',
          category: 'Boutique',
          title: 'Spiti Village Lodge',
          subtitle: 'Solar-heated mountain suites',
          image: GENERATED_IMAGES.spiti,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Kaza Acclimatization & Monastery',
        stops: [
          {
            id: 's-1-1',
            time: '09:00 AM',
            title: 'Key Monastery Morning Chants',
            duration: '2.5h',
            cost: 400,
            tags: ['Spiritual', 'Heritage'],
            image: GENERATED_IMAGES.spiti,
            indoor: true,
          },
          {
            id: 's-1-2',
            time: '01:00 PM',
            title: 'Kaza Sea-Buckthorn & Thukpa Lunch',
            duration: '1.5h',
            cost: 650,
            tags: ['Local Eats'],
            indoor: true,
          },
          {
            id: 's-1-3',
            time: '04:00 PM',
            title: 'Kibber Ridge Sunset Watch',
            duration: '2h',
            cost: 500,
            tags: ['Nature', 'Calm'],
            indoor: false,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'High Villages: Langza, Hikkim & Komic',
        stops: [
          {
            id: 's-2-1',
            time: '08:30 AM',
            title: 'World’s Highest Post Office (Hikkim)',
            duration: '1.5h',
            cost: 350,
            tags: ['Culture'],
            indoor: false,
          },
          {
            id: 's-2-2',
            time: '12:00 PM',
            title: 'Komic Monastery Barley Tea',
            duration: '1.5h',
            cost: 300,
            tags: ['Spiritual', 'Indoor'],
            indoor: true,
          },
          {
            id: 's-2-3',
            time: '07:30 PM',
            title: 'Langza Milky Way Stargazing',
            duration: '1.5h',
            cost: 400,
            tags: ['Night Sky'],
            indoor: false,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-spiti-bakery',
        title: 'Kaza Solar Bakery & Bukhari Lounge',
        category: 'Warm Refuge',
        matchPercent: 97,
        indoor: true,
        costDelta: -150,
        newCost: 350,
        duration: '2h',
        reason: 'Heated sun-room with hot butter tea when passes close',
        disruptions: ['Rain', 'Closed', 'Late', 'Other'],
      },
      {
        id: 'res-spiti-museum',
        title: 'Spiti Thangka & Fossil Gallery',
        category: 'Culture',
        matchPercent: 93,
        indoor: true,
        costDelta: -200,
        newCost: 300,
        duration: '1.5h',
        reason: 'Low-altitude walk in Kaza with curated local monk guides',
        disruptions: ['Closed', 'Rain', 'Other'],
      },
    ],
  },
  {
    id: 'kerala',
    name: 'Alleppey & Kumarakom',
    state: 'Kerala',
    region: 'Malabar Coast',
    subtitle: 'Kerala • Emerald Backwaters',
    description:
      'Slow mornings on kettuvallam houseboats, spice gardens & quiet toddy-palm canals.',
    heroImage: GENERATED_IMAGES.kerala,
    carouselTagline: 'Slow mornings on emerald-green lagoons',
    carouselIcon: 'sailing',
    weather: '29°C Mist',
    weatherIcon: 'wb_sunny',
    defaultDays: 4,
    dailyBudget: { Save: 2500, Balanced: 4800, Splurge: 11500 },
    vibes: ['Nature Immersion', 'No Alcohol', 'Spiritual Circuit'],
    axes: [0.38, 0.56, 0.52, 0.92, 0.82],
    localIntel:
      'Skip motorboats in main Alleppey town—take a 6:30 AM shikara canoe through the narrow Kainakary canals for pure silence and kingfishers.',
    highlights: {
      spots: [
        {
          id: 'kainakary',
          category: 'Lagoon',
          title: 'Kainakary Canals',
          subtitle: 'Dawn shikara paddle routes',
          image: GENERATED_IMAGES.kerala,
        },
        {
          id: 'kumarakom-bird',
          category: 'Nature',
          title: 'Kumarakom Sanctuary',
          subtitle: 'Mangrove boardwalks & herons',
          image: GENERATED_IMAGES.kerala,
        },
      ],
      food: [
        {
          id: 'karimeen',
          category: 'Local',
          title: 'Backwater Sadhya Kitchen',
          subtitle: 'Pearl spot in banana leaf',
          image: GENERATED_IMAGES.kerala,
        },
        {
          id: 'kashi-art',
          category: 'Cafe',
          title: 'Spice Yard Cafe',
          subtitle: 'Cardamom coffee & appam',
          image: GENERATED_IMAGES.kerala,
        },
      ],
      stays: [
        {
          id: 'coconut-lagoon',
          category: 'Heritage',
          title: 'Tharavadu Canal Villa',
          subtitle: 'Restored teakwood courtyard',
          image: GENERATED_IMAGES.kerala,
        },
        {
          id: 'vedic-houseboat',
          category: 'Houseboat',
          title: 'Solar Kettuvallam Suite',
          subtitle: 'Silent overnight lake drift',
          image: GENERATED_IMAGES.kerala,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Dawn Canals & Village Hearth',
        stops: [
          {
            id: 'k-1-1',
            time: '06:30 AM',
            title: 'Kainakary Narrow Canal Shikara',
            duration: '2.5h',
            cost: 900,
            tags: ['Nature', 'Calm'],
            image: GENERATED_IMAGES.kerala,
            indoor: false,
          },
          {
            id: 'k-1-2',
            time: '12:30 PM',
            title: 'Banana-Leaf Sadhya by the Lagoon',
            duration: '1.5h',
            cost: 750,
            tags: ['Local Eats'],
            indoor: true,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-kerala-ayurveda',
        title: 'Traditional Abhyanga & Herbal Tea',
        category: 'Wellness',
        matchPercent: 95,
        indoor: true,
        costDelta: 300,
        newCost: 1200,
        duration: '1.5h',
        reason: 'Monsoon-perfect indoor wellness session in Kumarakom',
        disruptions: ['Rain', 'Late', 'Other'],
      },
    ],
  },
  {
    id: 'udaipur',
    name: 'Udaipur',
    state: 'Rajasthan',
    region: 'Mewar',
    subtitle: 'Rajasthan • City of Lakes',
    description:
      'Golden sandstone havelis, mirror-still Lake Pichola & miniature painting ateliers.',
    heroImage: GENERATED_IMAGES.udaipur,
    carouselTagline: 'Amber havelis & sunlit Lake Pichola',
    carouselIcon: 'castle',
    weather: '26°C Golden',
    weatherIcon: 'wb_sunny',
    defaultDays: 4,
    dailyBudget: { Save: 2300, Balanced: 4900, Splurge: 12500 },
    vibes: ['Spiritual Circuit', 'No Alcohol', 'Hidden Gems'],
    axes: [0.46, 0.72, 0.45, 0.6, 0.97],
    localIntel:
      'Skip midday City Palace queues—enter right at 9:30 AM opening, then cross Gangaur Ghat on foot for rooftop sunset views.',
    highlights: {
      spots: [
        {
          id: 'gangaur',
          category: 'Heritage',
          title: 'Gangaur Ghat',
          subtitle: 'Lantern-lit lakeside arches',
          image: GENERATED_IMAGES.udaipur,
        },
        {
          id: 'monsoon-palace',
          category: 'Viewpoint',
          title: 'Sajjangarh Hilltop',
          subtitle: 'Aravalli ridge panoramas',
          image: GENERATED_IMAGES.udaipur,
        },
      ],
      food: [
        {
          id: 'jagat-niwas',
          category: 'Rooftop',
          title: 'Jharokha Lake Dining',
          subtitle: 'Ker sangri & Mewari thali',
          image: GENERATED_IMAGES.udaipur,
        },
        {
          id: 'jheel-ginger',
          category: 'Cafe',
          title: 'Jheel Ginger Coffee Bar',
          subtitle: 'Lakeside espresso & books',
          image: GENERATED_IMAGES.udaipur,
        },
      ],
      stays: [
        {
          id: 'raas-devigarh',
          category: 'Palace',
          title: 'Haveli Courtyard Suite',
          subtitle: 'Carved jali balconies',
          image: GENERATED_IMAGES.udaipur,
        },
        {
          id: 'bunkyard',
          category: 'Social',
          title: 'Ghatside Heritage Hostel',
          subtitle: 'Lake-view terrace',
          image: GENERATED_IMAGES.udaipur,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Old City Ghats & Miniature Art',
        stops: [
          {
            id: 'u-1-1',
            time: '08:00 AM',
            title: 'Gangaur Ghat & Jagdish Temple Walk',
            duration: '2h',
            cost: 400,
            tags: ['Heritage', 'Calm'],
            image: GENERATED_IMAGES.udaipur,
            indoor: false,
          },
          {
            id: 'u-1-2',
            time: '01:00 PM',
            title: 'Mewari Courtyard Thali',
            duration: '1.5h',
            cost: 900,
            tags: ['Local Eats'],
            indoor: true,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-udaipur-art',
        title: 'Pichwai Miniature Painting Atelier',
        category: 'Artisan Studio',
        matchPercent: 96,
        indoor: true,
        costDelta: 0,
        newCost: 700,
        duration: '2h',
        reason: 'Learn natural-pigment brushwork inside a cool haveli studio',
        disruptions: ['Rain', 'Closed', 'Other'],
      },
    ],
  },
  {
    id: 'jaipur',
    name: 'Jaipur',
    state: 'Rajasthan',
    region: 'Dhundhar',
    subtitle: 'Rajasthan • Pink City Heritage',
    description:
      'Terracotta facades, hilltop forts, astronomical observatories & block-print ateliers.',
    heroImage: GENERATED_IMAGES.jaipur,
    carouselTagline: 'Sandstone palaces, bazaar lanes & rooftop sunsets',
    carouselIcon: 'castle',
    weather: '25°C Clear',
    weatherIcon: 'wb_sunny',
    defaultDays: 4,
    dailyBudget: { Save: 1900, Balanced: 3800, Splurge: 9800 },
    vibes: ['Hidden Gems', 'Spiritual Circuit', 'No Alcohol'],
    axes: [0.52, 0.78, 0.65, 0.42, 0.96],
    localIntel:
      'Buy the composite heritage monument ticket at Hawa Mahal before 9 AM to skip queues at Amber Fort, Jantar Mantar, and Nahargarh.',
    highlights: {
      spots: [
        {
          id: 'hawa-mahal',
          category: 'Heritage',
          title: 'Hawa Mahal & Sireh Deori',
          subtitle: '953 jharokha lattice windows at dawn',
          image: GENERATED_IMAGES.jaipur,
          lat: 26.9239,
          lng: 75.8267,
        },
        {
          id: 'amber-fort',
          category: 'Fort',
          title: 'Amber Fort & Panna Meena Kund',
          subtitle: 'Mirror hall & geometric stepwell',
          image: GENERATED_IMAGES.jaipur,
          lat: 26.9855,
          lng: 75.8513,
        },
      ],
      food: [
        {
          id: 'lassiwala',
          category: 'Local',
          title: 'MI Road Clay-Cup Lassi',
          subtitle: 'Morning kulhad lassi & kachori',
          image: GENERATED_IMAGES.jaipur,
        },
        {
          id: 'johari-sweets',
          category: 'Street Food',
          title: 'Johari Bazaar Pyaaz Kachori',
          subtitle: 'Crisp heritage spice snacks',
          image: GENERATED_IMAGES.jaipur,
        },
      ],
      stays: [
        {
          id: 'jaipur-haveli',
          category: 'Heritage',
          title: 'Bani Park Courtyard Haveli',
          subtitle: 'Frescoed verandas & quiet garden',
          image: GENERATED_IMAGES.jaipur,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Pink City Courtyards & Stepwells',
        stops: [
          {
            id: 'j-1-1',
            time: '07:30 AM',
            title: 'Hawa Mahal Sunrise Terrace',
            duration: '1.5h',
            cost: 300,
            tags: ['Heritage', 'Photography'],
            image: GENERATED_IMAGES.jaipur,
            indoor: false,
            lat: 26.9239,
            lng: 75.8267,
          },
          {
            id: 'j-1-2',
            time: '10:00 AM',
            title: 'Jantar Mantar & City Palace Walk',
            duration: '2.5h',
            cost: 700,
            tags: ['Culture', 'Architecture'],
            indoor: true,
            lat: 26.9247,
            lng: 75.8246,
          },
          {
            id: 'j-1-3',
            time: '04:30 PM',
            title: 'Panna Meena Stepwell & Nahargarh Sunset',
            duration: '2.5h',
            cost: 500,
            tags: ['Hidden Gems', 'Viewpoint'],
            indoor: false,
            lat: 26.9373,
            lng: 75.8155,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Block Printing & Old Bazaar Flavours',
        stops: [
          {
            id: 'j-2-1',
            time: '09:30 AM',
            title: 'Sanganer Block-Print Studio Visit',
            duration: '2h',
            cost: 800,
            tags: ['Craft', 'Indoor'],
            indoor: true,
            lat: 26.8265,
            lng: 75.7876,
          },
          {
            id: 'j-2-2',
            time: '01:00 PM',
            title: 'Traditional Rajasthani Dal Baati Lunch',
            duration: '1.5h',
            cost: 650,
            tags: ['Local Eats'],
            indoor: true,
          },
          {
            id: 'j-2-3',
            time: '05:00 PM',
            title: 'Bapu Bazaar & Patrika Gate Dusk',
            duration: '2h',
            cost: 350,
            tags: ['Culture', 'Walk'],
            indoor: false,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-jaipur-blockprint',
        title: 'Anokhi Museum & Hand-Block Workshop',
        category: 'Museum',
        matchPercent: 95,
        indoor: true,
        costDelta: 0,
        newCost: 600,
        duration: '2h',
        reason: 'Restored haveli museum shielded from midday heat or sudden showers',
        disruptions: ['Rain', 'Closed', 'Other'],
        lat: 26.9888,
        lng: 75.8548,
      },
      {
        id: 'res-jaipur-gem',
        title: 'Albert Hall Museum Courtyard',
        category: 'Gallery',
        matchPercent: 90,
        indoor: true,
        costDelta: -200,
        newCost: 300,
        duration: '1.5h',
        reason: 'Indo-Saracenic galleries with cool marble floors and evening lighting',
        disruptions: ['Rain', 'Late', 'Closed'],
        lat: 26.9116,
        lng: 75.8195,
      },
    ],
  },
  {
    id: 'varanasi',
    name: 'Varanasi',
    state: 'Uttar Pradesh',
    region: 'Purvanchal',
    subtitle: 'Uttar Pradesh • Living Heritage Ghats',
    description:
      'Golden dawn boat rides, labyrinthine silk alleys, classical music & timeless river rituals.',
    heroImage: GENERATED_IMAGES.varanasi,
    carouselTagline: 'Dawn rowboats on ancient sandstone river ghats',
    carouselIcon: 'temple_hindu',
    weather: '23°C Misty Dawn',
    weatherIcon: 'wb_twilight',
    defaultDays: 3,
    dailyBudget: { Save: 1500, Balanced: 3000, Splurge: 7500 },
    vibes: ['Spiritual Circuit', 'Hidden Gems', 'No Alcohol'],
    axes: [0.46, 0.72, 0.85, 0.54, 0.99],
    localIntel:
      'Book a wooden hand-rowboat from Assi Ghat at 5:30 AM before motors start—the river is silent and reflections are sharpest.',
    highlights: {
      spots: [
        {
          id: 'assi-ghat',
          category: 'Ghat',
          title: 'Assi to Dashashwamedh Dawn Boat',
          subtitle: 'Golden mist & waking river steps',
          image: GENERATED_IMAGES.varanasi,
          lat: 25.2896,
          lng: 83.0067,
        },
        {
          id: 'sarnath',
          category: 'Heritage',
          title: 'Sarnath Dhamek Stupa',
          subtitle: 'Peaceful monastic deer park',
          image: GENERATED_IMAGES.varanasi,
          lat: 25.3811,
          lng: 83.0214,
        },
      ],
      food: [
        {
          id: 'banarasi-kachori',
          category: 'Breakfast',
          title: 'Kachori Sabzi & Malaiyyo',
          subtitle: 'Winter saffron milk froth in old lanes',
          image: GENERATED_IMAGES.varanasi,
        },
        {
          id: 'blue-lassi',
          category: 'Local',
          title: 'Old Alley Clay-Cup Lassi',
          subtitle: 'Pistachio & cardamom thick lassi',
          image: GENERATED_IMAGES.varanasi,
        },
      ],
      stays: [
        {
          id: 'ghat-haveli',
          category: 'Riverside',
          title: 'Darbhanga Ghat Heritage Inn',
          subtitle: 'Terrace overlooking morning boats',
          image: GENERATED_IMAGES.varanasi,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'River Ghats, Silk Weavers & Evening Aarti',
        stops: [
          {
            id: 'v-1-1',
            time: '05:45 AM',
            title: 'Assi Ghat Sunrise Rowboat Drift',
            duration: '2h',
            cost: 500,
            tags: ['Spiritual', 'Photography'],
            image: GENERATED_IMAGES.varanasi,
            indoor: false,
            lat: 25.2896,
            lng: 83.0067,
          },
          {
            id: 'v-1-2',
            time: '11:00 AM',
            title: 'Banarasi Handloom Silk Weaving Lane',
            duration: '2h',
            cost: 400,
            tags: ['Culture', 'Craft'],
            indoor: true,
            lat: 25.325,
            lng: 83.004,
          },
          {
            id: 'v-1-3',
            time: '06:00 PM',
            title: 'Dashashwamedh Ganga Aarti',
            duration: '1.5h',
            cost: 200,
            tags: ['Spiritual', 'Evening'],
            indoor: false,
            lat: 25.3068,
            lng: 83.0104,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Sarnath Calm & Classical Music',
        stops: [
          {
            id: 'v-2-1',
            time: '09:00 AM',
            title: 'Sarnath Stupa & Archaeological Museum',
            duration: '2.5h',
            cost: 300,
            tags: ['Heritage', 'Calm'],
            indoor: true,
            lat: 25.3811,
            lng: 83.0214,
          },
          {
            id: 'v-2-2',
            time: '02:00 PM',
            title: 'Banarasi Thali & Paan Trail',
            duration: '1.5h',
            cost: 550,
            tags: ['Local Eats'],
            indoor: true,
          },
          {
            id: 'v-2-3',
            time: '05:30 PM',
            title: 'Intimate Sitar & Tabla Recital',
            duration: '1.5h',
            cost: 600,
            tags: ['Music', 'Indoor'],
            indoor: true,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-varanasi-museum',
        title: 'Bharat Kala Bhavan Art Museum',
        category: 'Museum',
        matchPercent: 93,
        indoor: true,
        costDelta: -100,
        newCost: 200,
        duration: '1.5h',
        reason: 'Serene university campus gallery housing rare miniature paintings & sculptures',
        disruptions: ['Rain', 'Closed', 'Other'],
        lat: 25.2677,
        lng: 82.9913,
      },
      {
        id: 'res-varanasi-silk',
        title: 'Master Weaver Showroom & Chai Session',
        category: 'Artisan Studio',
        matchPercent: 91,
        indoor: true,
        costDelta: 0,
        newCost: 400,
        duration: '1.5h',
        reason: 'Stay dry while watching Jacquard brocade looms in action',
        disruptions: ['Rain', 'Late', 'Closed'],
      },
    ],
  },
  {
    id: 'rishikesh',
    name: 'Rishikesh',
    state: 'Uttarakhand',
    region: 'Garhwal Foothills',
    subtitle: 'Uttarakhand • River & Yoga Town',
    description:
      'Emerald Himalayan currents, forest footbridges, quiet meditation cafes & sunrise ridge hikes.',
    heroImage: GENERATED_IMAGES.rishikesh,
    carouselTagline: 'Emerald Himalayan river & forested foothill trails',
    carouselIcon: 'landscape',
    weather: '21°C Crisp Breeze',
    weatherIcon: 'air',
    defaultDays: 4,
    dailyBudget: { Save: 1600, Balanced: 3200, Splurge: 8200 },
    vibes: ['Nature Immersion', 'Spiritual Circuit', 'No Alcohol'],
    axes: [0.84, 0.72, 0.78, 0.94, 0.8],
    localIntel:
      'Stay in quiet Tapovan or across Ram Jhula for clean river views. Rishikesh is strictly vegetarian and alcohol-free across town.',
    highlights: {
      spots: [
        {
          id: 'ram-jhula',
          category: 'Landmark',
          title: 'Ram Jhula & Ganga Beaches',
          subtitle: 'Suspension bridges & white sand coves',
          image: GENERATED_IMAGES.rishikesh,
          lat: 30.1235,
          lng: 78.3137,
        },
        {
          id: 'neer-garh',
          category: 'Waterfall',
          title: 'Neer Garh Forest Waterfall',
          subtitle: 'Tiered turquoise foothill pools',
          image: GENERATED_IMAGES.rishikesh,
          lat: 30.1456,
          lng: 78.3341,
        },
      ],
      food: [
        {
          id: 'tapovan-cafe',
          category: 'Cafe',
          title: 'Little Buddha River-View Cafe',
          subtitle: 'Smoothie bowls & spiced ginger tea',
          image: GENERATED_IMAGES.rishikesh,
        },
      ],
      stays: [
        {
          id: 'ganga-retreat',
          category: 'Retreat',
          title: 'Tapovan Foothill Yoga Stay',
          subtitle: 'Dawn pranayama deck facing hills',
          image: GENERATED_IMAGES.rishikesh,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Ganga Suspension Bridges & Evening Aarti',
        stops: [
          {
            id: 'r-1-1',
            time: '07:00 AM',
            title: 'Guided Riverside Hatha Yoga Session',
            duration: '1.5h',
            cost: 400,
            tags: ['Wellness', 'Calm'],
            indoor: true,
            lat: 30.1292,
            lng: 78.318,
          },
          {
            id: 'r-1-2',
            time: '10:30 AM',
            title: 'Beatles Ashram Mural Forest Walk',
            duration: '2h',
            cost: 600,
            tags: ['Nature', 'Art'],
            image: GENERATED_IMAGES.rishikesh,
            indoor: false,
            lat: 30.1144,
            lng: 78.3125,
          },
          {
            id: 'r-1-3',
            time: '05:30 PM',
            title: 'Parmarth Niketan Sunset Ganga Aarti',
            duration: '1.5h',
            cost: 0,
            tags: ['Spiritual', 'Evening'],
            indoor: false,
            lat: 30.1194,
            lng: 78.3119,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'White-Water Rapids & Waterfall Trail',
        stops: [
          {
            id: 'r-2-1',
            time: '08:30 AM',
            title: 'Shivpuri 16 km River Rafting Run',
            duration: '3h',
            cost: 1200,
            tags: ['Adventure', 'River'],
            indoor: false,
            lat: 30.138,
            lng: 78.387,
          },
          {
            id: 'r-2-2',
            time: '02:00 PM',
            title: 'Neer Garh Waterfall Hike & Chai',
            duration: '2h',
            cost: 300,
            tags: ['Nature Immersion', 'Trek'],
            indoor: false,
            lat: 30.1456,
            lng: 78.3341,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-rishikesh-sound',
        title: 'Himalayan Sound-Bath & Breathwork Studio',
        category: 'Wellness',
        matchPercent: 94,
        indoor: true,
        costDelta: 0,
        newCost: 700,
        duration: '1.5h',
        reason: 'Warm indoor singing-bowl immersion when mountain rain cancels river trails',
        disruptions: ['Rain', 'Closed', 'Other'],
        lat: 30.1288,
        lng: 78.3175,
      },
      {
        id: 'res-rishikesh-ayurveda',
        title: 'Ayurvedic Herbal Tea & Cooking Class',
        category: 'Workshop',
        matchPercent: 89,
        indoor: true,
        costDelta: 150,
        newCost: 850,
        duration: '2h',
        reason: 'Learn sattvic mountain spices and herbal blends indoors',
        disruptions: ['Rain', 'Late', 'Closed'],
      },
    ],
  },
  {
    id: 'kochi',
    name: 'Kochi',
    state: 'Kerala',
    region: 'Malabar Coast',
    subtitle: 'Kerala • Spice Port & Art Town',
    description:
      'Chinese fishing nets at sunset, leafy Portuguese bungalows, indie art galleries & Malabar spice cafes.',
    heroImage: GENERATED_IMAGES.kochi,
    carouselTagline: 'Coastal art alleys, spice warehouses & golden nets',
    carouselIcon: 'sailing',
    weather: '29°C Sea Breeze',
    weatherIcon: 'wb_sunny',
    defaultDays: 4,
    dailyBudget: { Save: 1900, Balanced: 3600, Splurge: 8800 },
    vibes: ['Hidden Gems', 'Nature Immersion'],
    axes: [0.48, 0.72, 0.68, 0.76, 0.94],
    localIntel:
      'Rent a bicycle in Fort Kochi to glide between Princess Street, Mattancherry spice markets, and the sunset ferry pier.',
    highlights: {
      spots: [
        {
          id: 'chinese-nets',
          category: 'Coast',
          title: 'Fort Kochi Chinese Fishing Nets',
          subtitle: 'Iconic teak cantilevers at sunset',
          image: GENERATED_IMAGES.kochi,
          lat: 9.9693,
          lng: 76.2426,
        },
        {
          id: 'jew-town',
          category: 'Heritage',
          title: 'Mattancherry & Spice Warehouses',
          subtitle: 'Cardamom lanes & Dutch murals',
          image: GENERATED_IMAGES.kochi,
          lat: 9.9577,
          lng: 76.2594,
        },
      ],
      food: [
        {
          id: 'kashi-art',
          category: 'Cafe',
          title: 'Kashi Art Cafe Courtyard',
          subtitle: 'Malabar filter coffee & art walls',
          image: GENERATED_IMAGES.kochi,
        },
        {
          id: 'malabar-fish',
          category: 'Seafood',
          title: 'Appam & Coconut Fish Molee',
          subtitle: 'Fresh Arabian Sea catch',
          image: GENERATED_IMAGES.kochi,
        },
      ],
      stays: [
        {
          id: 'fort-kochi-bungalow',
          category: 'Boutique',
          title: 'Princess Street Veranda Bungalow',
          subtitle: 'Restored laterite & teak heritage',
          image: GENERATED_IMAGES.kochi,
        },
      ],
    },
    dayTemplates: [
      {
        dayNumber: 1,
        title: 'Heritage Lanes, Art Galleries & Sunset Nets',
        stops: [
          {
            id: 'k-1-1',
            time: '09:00 AM',
            title: 'St. Francis Church & Princess Street Cycle',
            duration: '2h',
            cost: 400,
            tags: ['Heritage', 'Slow'],
            indoor: false,
            lat: 9.9658,
            lng: 76.2425,
          },
          {
            id: 'k-1-2',
            time: '12:30 PM',
            title: 'Kashi Art Gallery & Courtyard Lunch',
            duration: '1.5h',
            cost: 750,
            tags: ['Art', 'Cafe'],
            indoor: true,
            lat: 9.9665,
            lng: 76.2442,
          },
          {
            id: 'k-1-3',
            time: '05:30 PM',
            title: 'Chinese Fishing Nets Golden-Hour Pier',
            duration: '1.5h',
            cost: 200,
            tags: ['Coast', 'Photography'],
            image: GENERATED_IMAGES.kochi,
            indoor: false,
            lat: 9.9693,
            lng: 76.2426,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Spice Markets & Kathakali Evening',
        stops: [
          {
            id: 'k-2-1',
            time: '10:00 AM',
            title: 'Mattancherry Dutch Palace & Spice Lanes',
            duration: '2.5h',
            cost: 450,
            tags: ['Culture', 'Hidden Gems'],
            indoor: true,
            lat: 9.9584,
            lng: 76.2594,
          },
          {
            id: 'k-2-2',
            time: '05:30 PM',
            title: 'Kerala Kathakali Makeup & Performance',
            duration: '2h',
            cost: 550,
            tags: ['Theatre', 'Indoor'],
            indoor: true,
            lat: 9.964,
            lng: 76.2435,
          },
        ],
      },
    ],
    rescuePool: [
      {
        id: 'res-kochi-gallery',
        title: 'David Hall Contemporary Art & Cafe',
        category: 'Gallery',
        matchPercent: 94,
        indoor: true,
        costDelta: -100,
        newCost: 450,
        duration: '1.5h',
        reason: 'Restored 1695 Dutch bungalow hosting local art shows when tropical showers roll in',
        disruptions: ['Rain', 'Closed', 'Other'],
        lat: 9.9675,
        lng: 76.2423,
      },
      {
        id: 'res-kochi-kathakali',
        title: 'Kerala Folklore Museum & Woodcarvings',
        category: 'Museum',
        matchPercent: 91,
        indoor: true,
        costDelta: 0,
        newCost: 500,
        duration: '2h',
        reason: 'Three stories of Malabar masks, bronze lamps, and traditional architecture indoors',
        disruptions: ['Rain', 'Late', 'Closed'],
        lat: 9.9324,
        lng: 76.2988,
      },
    ],
  },
];

export const VIBE_FILTERS = [
  'All Vibes',
  'No Alcohol',
  'Hidden Gems',
  'Spiritual Circuit',
  'Nature Immersion',
] as const;

export function calculateArchetypeFromAnswers(
  answers: Record<number, string>
): { primary: ArchetypeName; scores: AxisScores } {
  const totals: AxisScores = [0, 0, 0, 0, 0];
  const counts: Record<ArchetypeName, number> = {
    'Culture Cartographer': 0,
    'Solitude Seeker': 0,
    'Adrenaline Nomad': 0,
    'Slow Wanderer': 0,
    'Social Explorer': 0,
    'Luxury Escapist': 0,
    'Flavour Pilgrim': 0,
    'Surprise Me': 0,
  };

  let answeredCount = 0;
  for (const q of QUIZ_QUESTIONS) {
    const selectedId = answers[q.id];
    const opt = q.options.find((o) => o.id === selectedId);
    if (opt) {
      answeredCount++;
      opt.scores.forEach((v, idx) => {
        totals[idx] += v;
      });
      counts[opt.archetypeBoost] += 1;
    }
  }

  if (answeredCount === 0) {
    return {
      primary: 'Culture Cartographer',
      scores: ARCHETYPES['Culture Cartographer'].scores,
    };
  }

  let topArchetype: ArchetypeName = 'Culture Cartographer';
  let bestCount = -1;
  (Object.keys(counts) as ArchetypeName[]).forEach((name) => {
    if (counts[name] > bestCount) {
      bestCount = counts[name];
      topArchetype = name;
    }
  });

  const averaged = totals.map((sum) =>
    Number(Math.min(0.98, Math.max(0.2, sum / answeredCount)).toFixed(2))
  ) as AxisScores;

  // Blend slightly with the primary archetype's signature silhouette for crisp radar distinction
  const sig = ARCHETYPES[topArchetype].scores;
  const refined = averaged.map((val, i) =>
    Number((val * 0.55 + sig[i] * 0.45).toFixed(2))
  ) as AxisScores;

  return { primary: topArchetype, scores: refined };
}

export function computeDestinationMatch(
  userScores: AxisScores,
  destinationAxes: AxisScores
): number {
  const diffSum = userScores.reduce(
    (acc, val, i) => acc + Math.abs(val - destinationAxes[i]),
    0
  );
  const similarity = 1 - diffSum / 5;
  return Math.min(98, Math.max(76, Math.round(74 + similarity * 24)));
}

const ESSENTIAL_CHECKLIST_ITEMS: string[] = [
  'Pack power adapter',
  'Book local transport',
  'Download offline maps',
];

const DESTINATION_CHECKLIST_ITEMS: Record<string, string[]> = {
  hampi: [
    'Reserve early morning moped rental',
    'Carry wide-brim hat & 2L water bottle',
    'Keep cash for Tungabhadra coracle ferry',
  ],
  ziro: [
    'Print Arunachal Inner Line Permit (ILP)',
    'Pack waterproof windcheater for pine mist',
    'Withdraw cash in Hapoli before village walks',
  ],
  gokarna: [
    'Pack grippy sandals for cliffside beach trail',
    'Carry reef-safe sunscreen & dry pouch',
  ],
  spiti: [
    'Carry BSNL/Jio SIM & thermal base layers',
    'Pack altitude hydration salts & lip balm',
    'Confirm Kaza homestay heating availability',
  ],
  kerala: [
    'Pack light cottons & mosquito repellent',
    'Confirm 6:30 AM shikara canal pickup',
  ],
  udaipur: [
    'Pre-book 9:30 AM City Palace entry slot',
    'Pack modest shawl for temple ghat visits',
  ],
  jaipur: [
    'Pick up the composite monument ticket early',
    'Carry sun hat & small notes for bazaar autos',
  ],
  varanasi: [
    'Reserve dawn hand-rowboat at Assi Ghat',
    'Pack modest attire & slip-off shoes for temples',
  ],
  rishikesh: [
    'Carry quick-dry clothing for river rafting',
    'Pack light fleece for cool Himalayan evenings',
  ],
  kochi: [
    'Bring light rain shell for coastal showers',
    'Carry cash for Fort Kochi sunset ferry & cycles',
  ],
};

export function createDefaultChecklist(destinationId: string): ChecklistItem[] {
  const destItems = DESTINATION_CHECKLIST_ITEMS[destinationId] || [
    'Verify local weather & entry timings',
  ];

  const essentials: ChecklistItem[] = ESSENTIAL_CHECKLIST_ITEMS.map(
    (label, idx) => ({
      id: `chk-ess-${destinationId}-${idx}`,
      label,
      category: 'Essential',
      checked: false,
    })
  );

  const destinationSpecific: ChecklistItem[] = destItems.map((label, idx) => ({
    id: `chk-dest-${destinationId}-${idx}`,
    label,
    category: 'Destination',
    checked: false,
  }));

  return [...essentials, ...destinationSpecific];
}

export function generateItineraryForDestination(
  destination: Destination,
  daysCount: number,
  budgetTier: BudgetTier
): SavedItinerary {
  const multiplier =
    budgetTier === 'Save' ? 0.65 : budgetTier === 'Balanced' ? 1 : 1.9;
  const dailyCap = destination.dailyBudget[budgetTier];
  const budgetCap = dailyCap * daysCount;

  const builtDays: ItineraryDay[] = Array.from({ length: daysCount }, (_, idx) => {
    const dayNum = idx + 1;
    const template =
      destination.dayTemplates[idx % destination.dayTemplates.length];

    const fallbackTitle =
      idx < destination.dayTemplates.length
        ? template.title
        : `Slow Discovery & Hidden Trails (Day ${dayNum})`;

    const stops = template.stops.map((stop, sIdx) => ({
      ...stop,
      id: `${destination.id}-d${dayNum}-s${sIdx}-${Date.now()}`,
      cost: Math.round((stop.cost * multiplier) / 50) * 50,
      completed: false,
    }));

    return {
      dayNumber: dayNum,
      title: fallbackTitle,
      stops,
    };
  });

  return {
    id: `itin-${destination.id}-${Date.now()}`,
    destinationId: destination.id,
    destinationName: destination.name,
    daysCount,
    budgetTier,
    budgetCap,
    subtitle: `Curated ${destination.vibes[0] || 'Discovery'} Trail`,
    days: builtDays,
    preTripChecklist: createDefaultChecklist(destination.id),
    isOfflineSaved: false,
    lastSyncedAt: 'Just now',
    syncError: false,
  };
}
