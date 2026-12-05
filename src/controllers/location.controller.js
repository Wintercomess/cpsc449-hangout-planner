// Calls LocationIQ Autocomplete, which also works with partial names (e.g. "claremont hil").
// Returns an array of places, or [] when nothing matches (LocationIQ answers 404 then).
async function autocomplete(q, extraParams = '') {
  const apiKey = process.env.LOCATIONIQ_API_KEY;
  const url = `https://api.locationiq.com/v1/autocomplete?key=${apiKey}&q=${encodeURIComponent(q)}&format=json&limit=5&dedupe=1${extraParams}`;

  const response = await fetch(url);
  const data = await response.json();
  if (response.status === 404) return [];
  if (!response.ok) {
    const err = new Error(data.error || 'Location search failed');
    err.status = response.status;
    throw err;
  }
  return data;
}

// GET /api/location/search?q=...&lat=...&lon=...
// Searches the whole world. If the browser sent the user's location, up to 3 places
// within about 100 km come first, then worldwide results fill the rest (max 5 total).
async function searchLocation(req, res) {
  const { q, lat, lon } = req.query;

  if (!q) {
    return res.status(400).json({ success: false, error: 'Search query (q) is required' });
  }

  let nearby = [];
  const userLat = Number(lat);
  const userLon = Number(lon);
  if (lat && lon && Number.isFinite(userLat) && Number.isFinite(userLon)) {
    const box = [userLon - 1, userLat - 1, userLon + 1, userLat + 1].join(',');
    nearby = (await autocomplete(q, `&viewbox=${box}&bounded=1`)).slice(0, 3);
  }
  const worldwide = await autocomplete(q);

  // Nearby first, then worldwide, without listing the same place twice
  const seen = new Set();
  const data = [...nearby, ...worldwide]
    .filter((place) => {
      if (seen.has(place.place_id)) return false;
      seen.add(place.place_id);
      return true;
    })
    .slice(0, 5);

  if (!data.length) {
    return res.status(404).json({ success: false, error: 'No places found' });
  }
  res.status(200).json({ success: true, data });
}

module.exports = {
  searchLocation
};
