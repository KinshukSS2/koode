// Approximate centre points. People pick an area, never a house, so nobody's
// address is stored. Add more rows to cover more of Kerala.
export const ORIGINS = [
  { id: 'cok', name: 'Kochi airport', kind: 'airport', lat: 10.157, lng: 76.393, meet: 'Arrivals exit',
    fee: 60, // what a cab pays to enter the airport. Check it: it comes from a travel guide, not the airport
    // exitMin is a guess at landing to walking out. International has immigration and more bags.
    terminals: [
      { id: 'T1', name: 'Domestic', exitMin: 20 },
      { id: 'T3', name: 'International', exitMin: 45 },
    ] },
  { id: 'ers', name: 'Ernakulam Junction station', kind: 'station', lat: 9.969, lng: 76.2905, meet: 'Main entrance, by the ticket hall' },
  { id: 'tcr', name: 'Thrissur railway station', kind: 'station', lat: 10.5149, lng: 76.2075, meet: 'Main entrance, by the auto stand' },
];

export const AREAS = [
  { id: 'angamaly', name: 'Angamaly', lat: 10.196, lng: 76.386 },
  { id: 'koratty', name: 'Koratty', lat: 10.267, lng: 76.353 },
  { id: 'chalakudy', name: 'Chalakudy', lat: 10.307, lng: 76.334 },
  { id: 'kodakara', name: 'Kodakara', lat: 10.372, lng: 76.306 },
  { id: 'irinjalakuda', name: 'Irinjalakuda', lat: 10.342, lng: 76.211 },
  { id: 'ollur', name: 'Ollur', lat: 10.48, lng: 76.239 },
  { id: 'thrissur', name: 'Thrissur town', lat: 10.5276, lng: 76.2144 },
  { id: 'mannuthy', name: 'Mannuthy', lat: 10.533, lng: 76.261 },
  { id: 'kodungallur', name: 'Kodungallur', lat: 10.233, lng: 76.195 },
  { id: 'triprayar', name: 'Triprayar', lat: 10.413, lng: 76.113 },
  { id: 'guruvayur', name: 'Guruvayur', lat: 10.594, lng: 76.041 },
  { id: 'kunnamkulam', name: 'Kunnamkulam', lat: 10.65, lng: 76.07 },
  { id: 'wadakkanchery', name: 'Wadakkanchery', lat: 10.66, lng: 76.25 },
  { id: 'palakkad', name: 'Palakkad town', lat: 10.775, lng: 76.654 },
  { id: 'aluva', name: 'Aluva', lat: 10.108, lng: 76.351 },
  { id: 'edappally', name: 'Edappally', lat: 10.025, lng: 76.308 },
  { id: 'kakkanad', name: 'Kakkanad', lat: 10.015, lng: 76.341 },
  { id: 'ernakulam', name: 'Ernakulam town', lat: 9.98, lng: 76.282 },
  { id: 'perumbavoor', name: 'Perumbavoor', lat: 10.107, lng: 76.477 },
  { id: 'muvattupuzha', name: 'Muvattupuzha', lat: 9.989, lng: 76.579 },
  { id: 'kothamangalam', name: 'Kothamangalam', lat: 10.06, lng: 76.635 },
  { id: 'thodupuzha', name: 'Thodupuzha', lat: 9.896, lng: 76.718 },
  { id: 'pala', name: 'Pala', lat: 9.709, lng: 76.683 },
  { id: 'kottayam', name: 'Kottayam town', lat: 9.592, lng: 76.522 },
  { id: 'changanassery', name: 'Changanassery', lat: 9.442, lng: 76.536 },
  { id: 'thiruvalla', name: 'Thiruvalla', lat: 9.384, lng: 76.574 },
  { id: 'cherthala', name: 'Cherthala', lat: 9.685, lng: 76.336 },
  { id: 'alappuzha', name: 'Alappuzha town', lat: 9.498, lng: 76.339 },
];

// Car toll for one trip, in rupees. Looked up in December 2026: check them now and
// then. gates are the [lng, lat] of the outermost booths, one for each direction.
export const TOLLS = [
  { id: 'paliyekkara', name: 'Paliyekkara toll', price: 90, gates: [[76.2602683, 10.44296], [76.2600055, 10.4428047]] },
  { id: 'panniyankara', name: 'Panniyankara toll', price: 120, gates: [[76.4586616, 10.5909084], [76.4584266, 10.5913645]] },
  { id: 'kumbalam', name: 'Kumbalam toll', price: 50, gates: [[76.313624, 9.8952914], [76.3134643, 9.8953242]] },
];

// Countries whose numbers can log in. Keep this list short: every country here
// can make the server send a paid SMS. min and max count the digits after the code.
export const COUNTRIES = [
  { code: '91', name: 'India', min: 10, max: 10 },
  { code: '971', name: 'UAE', min: 9, max: 9 },
  { code: '966', name: 'Saudi Arabia', min: 9, max: 9 },
  { code: '974', name: 'Qatar', min: 8, max: 8 },
  { code: '965', name: 'Kuwait', min: 8, max: 8 },
  { code: '968', name: 'Oman', min: 8, max: 8 },
  { code: '973', name: 'Bahrain', min: 8, max: 8 },
  { code: '44', name: 'United Kingdom', min: 10, max: 10 },
  { code: '1', name: 'USA and Canada', min: 10, max: 10 },
  { code: '61', name: 'Australia', min: 9, max: 9 },
  { code: '65', name: 'Singapore', min: 8, max: 8 },
  { code: '60', name: 'Malaysia', min: 9, max: 10 },
];

export const origin = (id) => ORIGINS.find((o) => o.id === id);
export const terminal = (o, id) => o.terminals?.find((t) => t.id === id);

// When someone is likely to be outside and ready to go.
export const outAt = (o, terminalId, landsAt) => landsAt + (terminal(o, terminalId)?.exitMin ?? 0) * 60_000;

// Two terminals: the domestic rider walks over, since international riders usually have more bags.
export function meetAt(o, mine, theirs) {
  const at = [mine, theirs].includes('T3') ? 'T3' : mine;
  const t = terminal(o, at);
  return { text: t ? `${t.name} terminal (${t.id}), arrivals exit` : o.meet, walk: !!t && mine !== at };
}
export const area = (id) => AREAS.find((a) => a.id === id);
