// Everything you're likely to change lives here.
export const SITE_NAME = process.env.SITE_NAME || '9 2 5';

// Prices are in cents so money math stays exact.
export const PLANS = {
  artist: {
    name: 'Artist', price: 219, royalty: 90, artists: 3, labels: 1,
    customLabel: false, extraArtists: false, keepsSongs: false, presave: false, contracts: false,
    features: ['90% royalties', 'Up to 3 artists', 'Songs are removed if the subscription ends'],
  },
  label: {
    name: 'Label', price: 349, royalty: 95, artists: 15, labels: 1,
    customLabel: true, extraArtists: true, keepsSongs: true, presave: false, contracts: false,
    features: ['95% royalties', 'Your own label name', '15 artists, extra artists $1 each per month', 'Songs stay up after you leave'],
  },
  business: {
    name: 'Business', price: 699, royalty: 100, artists: Infinity, labels: 3,
    customLabel: true, extraArtists: false, keepsSongs: true, presave: false, contracts: false,
    features: ['100% royalties', 'Unlimited artists', '3 labels, each with its own roster', 'Songs stay up after you leave'],
  },
  max: {
    name: 'Max', price: 1075, royalty: 100, artists: Infinity, labels: Infinity,
    customLabel: true, extraArtists: false, keepsSongs: true, presave: true, contracts: true,
    features: ['100% royalties', 'Unlimited labels and artists', 'Presave links', 'Custom contracts', 'Songs stay up after you leave'],
  },
};
export const EXTRA_ARTIST_PRICE = 100;
export const GRACE_DAYS = 7; // days after a missed renewal before a subscription ends
