// @ts-check
//
// A ride's preview for the feed: a short line of power (else heart rate,
// else speed) and a thinned GPS track.
//
//   ridePreview(samples, {points, trackPoints})
//     -> {plot: {key, values} | null, track: [{lat, lon}]} or null when there's nothing to show
//

const KEYS = ['power', 'heartRate', 'speed'];

const num = v => typeof v === 'number' && Number.isFinite(v);

// bucket means, so a short spike doesn't vanish between picked samples
function downsample(values, n) {
    if(values.length <= n) return values.map(v => Math.round(v));
    const out = [];
    for(let i = 0; i < n; i++) {
        const a = Math.floor(i * values.length / n), b = Math.floor((i + 1) * values.length / n);
        let sum = 0;
        for(let k = a; k < b; k++) sum += values[k];
        out.push(Math.round(sum / Math.max(1, b - a)));
    }
    return out;
}

function ridePreview(samples = [], {points = 120, trackPoints = 200} = {}) {
    let plot = null;
    for(const key of KEYS) {
        const vals = samples.map(s => s?.[key]);
        if(vals.filter(v => num(v) && v > 0).length < 30) continue;
        plot = {key, values: downsample(vals.map(v => (num(v) ? v : 0)), points)};
        break;
    }
    const gps = samples.filter(s => num(s?.lat) && num(s?.lon) && !(s.lat === 0 && s.lon === 0));
    const step = Math.max(1, Math.ceil(gps.length / trackPoints));
    const track = gps.length >= 2
        ? gps.filter((_, i) => i % step === 0 || i === gps.length - 1).map(s => ({lat: s.lat, lon: s.lon}))
        : [];
    return plot || track.length ? {plot, track} : null;
}

export { ridePreview };
