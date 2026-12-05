export const mockEvents = [
  {
    id: 'evt-lagos-tech',
    title: 'Lagos Tech & Systems Night',
    city: 'Lagos',
    venue: 'Landmark Centre',
    startsAt: '2026-12-20T18:00:00Z',
    published: true,
    tiers: [
      { id: 'tier-lagos-regular', name: 'Regular', priceCents: 250000, capacity: 120, seatsRemaining: 48 },
      { id: 'tier-lagos-vip', name: 'VIP', priceCents: 500000, capacity: 40, seatsRemaining: 0 },
    ],
  },
  {
    id: 'evt-abuja-jazz',
    title: 'Abuja Jazz Night',
    city: 'Abuja',
    venue: 'Transcorp Hall',
    startsAt: '2026-12-05T19:30:00Z',
    published: true,
    tiers: [
      { id: 'tier-jazz-standard', name: 'Standard', priceCents: 180000, capacity: 80, seatsRemaining: 12 },
      { id: 'tier-jazz-premium', name: 'Premium', priceCents: 350000, capacity: 30, seatsRemaining: 5 },
    ],
  },
  {
    id: 'evt-portharcourt',
    title: 'Port Harcourt Startup Mixer',
    city: 'Port Harcourt',
    venue: 'The Shell Hall',
    startsAt: '2027-01-15T16:00:00Z',
    published: true,
    tiers: [
      { id: 'tier-ph-mixer', name: 'Community Pass', priceCents: 95000, capacity: 100, seatsRemaining: 72 },
    ],
  },
  {
    id: 'evt-enugu',
    title: 'Enugu Product Conference',
    city: 'Enugu',
    venue: 'International Conference Centre',
    startsAt: '2027-02-12T09:00:00Z',
    published: true,
    tiers: [
      { id: 'tier-enugu-early', name: 'Early Bird', priceCents: 120000, capacity: 200, seatsRemaining: 0 },
    ],
  },
];
