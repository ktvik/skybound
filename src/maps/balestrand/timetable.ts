import type { Timetable } from '../common/timetable';

const timetable: Timetable = {
  source: 'Norled 1046 Vangsnes–Hella–Dragsvik, weekdays in winter (havspor.no, skyss.no); express boat 890 Bergen–Sogndal, winter',
  lines: [
    {
      id: '1046', mode: 'ferry', pace: 6.5,
      runs: [
        { stops: ['Vangsnes', 'Hella', 'Dragsvik'], takes: [0, [14, 20], 30], times: '00:50 05:30 07:35 08:15 08:45 09:25 09:55 10:35 11:05 11:45 12:15 12:55 13:25 14:05 17:30 18:00 18:40 19:10 19:55 21:05 23:40' },
        { stops: ['Vangsnes', 'Hella', 'Dragsvik'], takes: [0, [15, 25], 35], times: '14:35 15:15 16:10 16:40 22:20' },
        { stops: ['Vangsnes', 'Hella'], takes: [0, 15], times: '02:10 03:10 04:45 20:25' },
        { stops: ['Dragsvik', 'Hella', 'Vangsnes'], takes: [0, [9, 15], 30], times: '00:15 01:25 06:05 06:55 07:40 08:10 08:50 09:20 10:00 10:30 11:10 11:40 12:20 12:50 13:30 14:00 14:40 17:25 18:05 18:35 19:15 23:05' },
        { stops: ['Dragsvik', 'Hella', 'Vangsnes'], takes: [0, [10, 20], 35], times: '15:25 16:00 16:50 19:45 21:40' },
        { stops: ['Dragsvik', 'Hella'], takes: [0, 10], times: '20:30' },
        { stops: ['Hella', 'Vangsnes'], takes: [0, 15], times: '02:45 03:45 05:05 20:45' },
      ],
    },
    {
      id: '890', mode: 'ferry', pace: 15,
      runs: [
        { stops: ['Vik', 'Balestrand', 'Leikanger'], to: 'Sogndal', takes: [0, [18, 20], 49], times: '20:31' },
        { stops: ['Leikanger', 'Balestrand', 'Vik'], to: 'Bergen', takes: [0, [18, 20], 38], times: '07:30' },
      ],
    },
  ],
};
export default timetable;
