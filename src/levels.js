// Level data only. No logic lives here.
// wind.mode: 'none' | 'steady' (speed) | 'shot' (new random wind each shot, +-max)
//            | 'gust' (random base each shot, +-max, plus mid-flight gusts of +-gust around the base)
// Wind speed is signed: positive blows toward the targets (right), negative toward the archer.
export const LEVELS = [
  {
    id: 1, name: 'Meadow Warm-up', hint: 'No wind. Follow the dotted guide.',
    theme: { id: 'field', skyTop: '#4aa8ff', skyBottom: '#d9f2ff', groundTop: '#5fbf4d', groundBottom: '#3c8a34' },
    arrows: 8, targetScore: 40, guide: true,
    wind: { mode: 'none' },
    targets: [{ x: 640, y: 390, r: 58 }],
  },
  {
    id: 2, name: 'Whispering Forest', hint: 'A light, steady breeze pushes arrows right.',
    theme: { id: 'forest', skyTop: '#7fc8a9', skyBottom: '#e6f6d8', groundTop: '#4a9a4a', groundBottom: '#2f6b35' },
    arrows: 9, targetScore: 40, guide: true,
    wind: { mode: 'steady', speed: 3 },
    targets: [{ x: 700, y: 370, r: 52 }],
  },
  {
    id: 3, name: 'Windy Peaks', hint: 'The wind changes every shot. Far target!',
    theme: { id: 'mountain', skyTop: '#5d8fd6', skyBottom: '#dbe9f7', groundTop: '#8fae78', groundBottom: '#5d7a52' },
    arrows: 9, targetScore: 45, guide: false,
    wind: { mode: 'shot', max: 5 },
    targets: [{ x: 820, y: 345, r: 50 }],
  },
  {
    id: 4, name: 'Dusk Run', hint: 'A moving target and a fixed one. Time your shot.',
    theme: { id: 'dusk', skyTop: '#2b1b4f', skyBottom: '#ff9a62', groundTop: '#4f3a5e', groundBottom: '#2c1f3a' },
    arrows: 10, targetScore: 50, guide: false,
    wind: { mode: 'shot', max: 3 },
    targets: [
      { x: 730, y: 320, r: 48, move: { amp: 80, speed: 1.1, phase: 0 } },
      { x: 560, y: 410, r: 38 },
    ],
  },
  {
    id: 5, name: 'Storm Front', hint: 'Gusts hit mid-flight. Small targets.',
    theme: { id: 'storm', skyTop: '#252c3b', skyBottom: '#6c7a8c', groundTop: '#4a5d44', groundBottom: '#2d3b2b' },
    arrows: 12, targetScore: 45, guide: false,
    wind: { mode: 'gust', max: 4, gust: 8, interval: [0.15, 0.4] },
    targets: [
      { x: 560, y: 405, r: 36 },
      { x: 700, y: 290, r: 36 },
      { x: 820, y: 385, r: 36 },
    ],
  },
  {
    id: 6, name: 'Castle Finale', hint: 'Strong gusts, moving targets, and a golden x3 bonus!',
    theme: { id: 'castle', skyTop: '#3d6fb5', skyBottom: '#f2e3c6', groundTop: '#7e9a5a', groundBottom: '#4e6639' },
    arrows: 14, targetScore: 70, guide: false,
    wind: { mode: 'gust', max: 5, gust: 10, interval: [0.12, 0.35] },
    targets: [
      { x: 640, y: 330, r: 40, move: { amp: 70, speed: 1.3, phase: 0 } },
      { x: 780, y: 385, r: 40, move: { amp: 55, speed: 1.7, phase: 2 } },
      { x: 710, y: 245, r: 28, move: { amp: 45, speed: 2.2, phase: 1 }, bonus: true, mult: 3 },
    ],
  },
];

export const LEVEL_COUNT = LEVELS.length;
