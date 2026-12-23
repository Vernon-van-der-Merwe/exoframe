/**
 * What the drawings over the plans show. Metres: x to the right, z down, y up. Only one half is written down:
 * the other is the same turned half a turn, as in the scenes. `P(angle, radius, y)` is a point on a ring.
 */
const P = (a, r, y = 0) => [+(Math.cos(a) * r).toFixed(1), +(Math.sin(a) * r).toFixed(1), y];
const ring = (r, a0, a1, y = 0, n = 20) => Array.from({ length: n + 1 }, (_, i) => P(a0 + ((a1 - a0) * i) / n, r, y));
const PI = Math.PI;

export const PLANS = {
  valley: {
    title: 'The valley', names: 'Seedhall · Terrace · Husk',
    line: 'Two green slopes face each other across a stream. The seed hall stands in the middle, open on all sides.',
    fight: ['Core on the floor of the hall, seen from every terrace', 'Mechs own the wide valley floor', 'People own the cliffs, stairs and houses above', 'The hall roof stops shots from straight above'],
    water: [[27, -2.8, 44, 5.6]],
    core: [[0, 0, 1], 8.6, 'Core, 1 m up'],
    mech: [[[-69, 11], [-34, 12], [-16, 18], [0, 19.5], [16, 18], [34, 11], [69, 10]]],
    foot: [[[-48, 9, 0], [-48, 20, 6]], [[48.6, 8, 0], [48.6, 19, 6]], [[-70, 22, 6], [-46, 22, 6], [-44, 26, 6], [-21, 26, 6]], [[21, 25, 6], [45, 25, 6], [47, 21, 6], [70, 21, 6]], [[-19, 27.4, 6], [-19, 37, 12]], [[21.6, 26.6, 6], [21.6, 36, 12]], [[-70, 36, 12], [-20, 36, 12], [-18, 31, 12], [19, 31, 12], [22, 39, 12], [70, 36, 12]], [[-46.6, 40, 12], [-46.6, 51, 19]], [[47.6, 39.4, 12], [47.6, 50, 19]]],
    wall: [[[-72, 19], [-45, 19]], [[-45, 23], [-20, 23]], [[20, 22], [46, 22]], [[46, 18], [72, 18]], [[-20, 28], [-7, 28]], [[7, 28], [20, 28]], [[-45, 37, 6], [-20, 37, 6]], [[20, 36, 6], [46, 36, 6]]],
    inside: [[-4.2, 28, 8.4, 9, 0, 'Vault'], [-16, 35.8, 30, 8.8, 12, 'Glasshouse'], [23, 26.8, 8, 6.5, 6], [-30, 27.8, 7, 6.5, 6]],
    pads: [[[-9, 12, 0], [-12, 31, 12]], [[36, 24.6, 6], [36, 53, 19]], [[-58, 35, 12], [-34, 9, 0]]],
    perch: [[27, 0, 14], [70, 12, 9]],
    sky: { rect: [-72, -28, 144, 56] },
    high: [[-60, 13, 0], [-66, 25, 6], [-36, 41, 12], [12, 60, 19], [62, 57, 19]],
    cut: { name: 'Cut across the stream', from: -72, ground: [[-72, 33], [-66, 33], [-66, 19], [-47, 19], [-47, 12], [-28, 12], [-28, 0], [-3, 0], [-3, -0.8], [3, -0.8], [3, 0], [28, 0], [28, 12], [47, 12], [47, 19], [66, 19], [66, 33], [72, 33]], shape: 'M-12.5,0 C-13,10 -7,16.5 0,16.5 C7,16.5 13,10 12.5,0', core: [0, 1], marks: [[-37, 12], [-56, 19], [20, 0]] },
  },
  crater: {
    title: 'The crater', names: 'Millring · Weir · Sluice',
    line: 'Rings of round clay houses inside an old crater. Meltwater runs over two arches and turns two big wheels.',
    fight: ['Core on an island: two bridges, or fly, or wade', 'The fight goes round and round, no dead ends', 'The two water arches cut the ring into halves', 'Whoever holds the upper ring looks down on all'],
    water: 'ring',
    core: [[0, 0, 2], 7, 'Core on the island, 2 m up'],
    mech: [ring(32, 0.06, PI - 0.06), [[0, 32], [0, 14, 2]], [[0, 34], [0, 42, 5]]],
    foot: [ring(42.5, 0.06, PI - 0.06, 5), ring(56, 0.06, PI - 0.06, 11), ...[0.3, 2.84].map((a) => [P(a, 33), P(a, 41, 5)]), ...[1.16, 2.55].map((a) => [P(a, 44, 5), P(a, 55, 11)])],
    wall: [ring(40, 0.4, 1.45), ring(40, 1.7, 2.75), ring(53, 0.15, 1.05, 5), ring(53, 1.3, 2.45, 5), [[29, 2.2], [66, 2.2, 5]]],
    inside: [...[0.42, 0.62, 0.86, 1.95, 2.2, 2.52, 2.74].map((a) => { const [x, z] = P(a, 42); return [x - 2.4, z - 2.4, 4.8, 4.8, 0, a === 0.62 ? 'Workshops' : a === 2.2 ? 'Workshops' : '']; })],
    pads: [[P(0.98, 36.6), P(1.02, 57, 11)], [P(2.5, 29.8), P(2.5, 44, 5)], [P(2.0, 43.6, 5), P(1.95, 17, 2)]],
    perch: [[46, 0, 14], [...P(0.87, 61.5, 24)], [...P(2.27, 61.5, 26)]],
    sky: { circle: 40 },
    high: [[...P(1.2, 30, 0)], [...P(1.42, 46, 5)], [...P(1.42, 60, 11)], [...P(2.9, 47, 5)], [...P(2.9, 60.5, 11)]],
    cut: { name: 'Cut through the middle', from: -78, ground: [[-78, 23], [-66, 23], [-65.5, 11], [-53, 11], [-53, 5], [-40, 5], [-40, 0], [-26.5, 0], [-26.5, -0.6], [-18.5, -0.6], [-18.5, 2], [18.5, 2], [18.5, -0.6], [26.5, -0.6], [26.5, 0], [40, 0], [40, 5], [53, 5], [53, 11], [65.5, 11], [66, 23], [78, 23]], shape: 'M-15.5,2 C-15.5,12 -9,18 0,18 C9,18 15.5,12 15.5,2', core: [0, 2], marks: [[-33, 0], [-46.5, 5], [-59, 11], [33, 0]] },
  },
  ridge: {
    title: 'The ridge', names: 'Highbloom · Petal · Windstep',
    line: 'A village on a mountain ridge above the clouds. The seed bank hangs under a giant flower on the summit.',
    fight: ['Core on the summit: king of the hill', 'Mechs climb one wide street from each end', 'People climb the flanks: cliffs, shelves, rope bridges', 'Open air for flyers, but nowhere to hide there'],
    core: [[0, 0, 24], 8.9, 'Core on the summit, 24 m'],
    mech: [[[70, 0, 12], [52, 0, 12], [42, 0, 18], [26, 0, 18], [16, 0, 24], [10, 0, 24]], [[-62, 16], [-60, 42], [-55, 65], [-34, 65], [-31, 46], [24, 46], [31, 38], [47, 37], [53, 30], [53, 16]]],
    foot: [[[26, 43, 0], [26, 30, 7]], [[-44, 48, 0], [-44, 35, 7]], [[-34.6, 27, 14], [-39, 46.4, 19]], [[13, 29.4, 14], [35.5, 44.6, 10]], [[-33, 28.6, 14], [12, 28.6, 14]], [[26, 29, 7], [44, 28, 7]]],
    wall: [[[-17, 18, 14], [-6, 18, 14]], [[6, 18, 14], [17, 18, 14]], [[17, 14, 7], [42, 14, 7]], [[42, 12], [72, 12]], [[-34, 31], [13, 31]], [[13, 31], [46, 31]]],
    inside: [[-3.5, 11, 6, 7, 14, 'Vault'], [-29, 50.8, 30, 10.4, 0, 'Glasshouse'], [19, 21, 16, 7.2, 7, 'Glasshouse'], [27, 7, 8, 6, 18]],
    pads: [[[-2, 36, 0], [-8, 13, 24]], [[56, 17, 0], [57, 3, 12]], [[-28, 28.6, 14], [-13, 7, 24]], [[39.4, 47, 10], [31, 3, 18]]],
    perch: [[-43.2, 53.2, 34], [47, 8.6, 27], [22, -8.4, 31]],
    sky: { rect: [-72, 31, 144, 41], both: true },
    high: [[-12, 12, 24], [36, -3, 18], [64, -3, 12], [-24, 25, 14], [40, 25, 7], [-64, 60, 0], [44, 53, 10], [-46, 58, 19]],
    cut: { name: 'Cut along the village street', from: -72, ground: [[-72, 12], [-42, 12], [-42, 18], [-17, 18], [-17, 24], [17, 24], [17, 18], [42, 18], [42, 12], [72, 12]], shape: 'M-19,43 C-12,39 -5,38 -4,37 L-14,24 M4,37 L14,24 M-4,37 L4,37 C5,38 12,39 19,43', core: [0, 24], marks: [[-30, 18], [-57, 12], [57, 12]], floor: 0, tall: 250 },
  },
};
