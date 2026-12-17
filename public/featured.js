// Recent Pump launches observed in the 5 October 2026 volume snapshot.
export const featured = [
  ['Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump', 'baton', 'baton'],
  ['7VertkgF9KLhxxJXHX6uaWuoYZTP9LdGj2bWmVXVpump', 'Agency', 'Agency'],
  ['DoVAVzViX8Bjy3r15nwikSaSbzE6dV4ovd28aWpJpump', 'HIGGS', 'Higgspad'],
  ['8nPoBHiBM6pybxMws9PA2JRb9BjkppBfqcZGmot4DMBC', 'Human', 'Team Human'],
  ['F5WvFdG9sCfhv3bVYAMJNWiwpx5e3X2uvpXDtLtdsDJs', 'Ash', 'Ash Ketchum'],
  ['Aqv8Gj8MesSzuEsgigq4kEDWVRFHgPUZq4Po4Q1Mpump', 'SM', 'Super Model'],
].map(([mint, symbol, name], i) => ({mint, symbol, name, plan: i % 2 ? 'tower' : 'studio', featured: true}));
export const cohort = { reviewed: '2026-10-11', snapshot: '2026-10-05', source: 'https://dextrading.com/academy/top-solana-meme-coins-on-dex' };
