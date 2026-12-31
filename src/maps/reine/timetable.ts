import type { Timetable } from '../common/timetable';

const timetable: Timetable = {
  source: 'Reis Nordland 773 (autumn and winter 2026/27), 742 and 300 (January 2027); Torghatten Nord 18-782, a Tuesday, 7 September 2026 to 16 May 2027',
  lines: [
    {
      id: '773', mode: 'ferry', pace: 9,
      runs: [{ stops: ['Reine', 'Rostad', 'Kirkefjord', 'Vindstad', '>'], to: 'Vindstad', takes: [0, [14, 15], [24, 25], [40, 45], null], times: '10:00 14:15' }],
    },
    {
      id: '782', mode: 'ferry', pace: 8.5,
      runs: [
        { stops: ['Moskenes', '>'], to: 'Bodø', times: '08:00 12:15 20:30' },
        { stops: ['>', 'Moskenes'], times: '04:15 12:00 20:00' },
      ],
    },
    {
      id: '742', mode: 'bus', vehicle: 'nordland', pace: 15,
      runs: [
        { stops: ['<', 'Moskenes', 'Reine', 'Hamnøy', '>'], to: 'Leknes', takes: [null, -10, 0, 6, null], times: '06:43 09:20 11:23 16:23 20:23' },
        { stops: ['>', 'Hamnøy', 'Reine', 'Moskenes', '<'], to: 'Å i Lofoten', takes: [null, -6, 0, 9, null], times: '09:57 11:57 14:45 17:06 22:37' },
      ],
    },
  ],
};
export default timetable;
