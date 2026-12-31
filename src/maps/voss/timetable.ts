import type { Timetable } from '../common/timetable';

const timetable: Timetable = {
  source: 'Vy F4 and R40, 13 December 2026 to 30 April 2027 (vy.no, togspor.no); Skyss 950',
  lines: [
    {
      // Trains between Bergen and Voss turn here.
      id: 'R40', mode: 'rail', vehicle: 'class75', tracks: ['2', '3'], pace: 21,
      runs: [
        { stops: ['Voss', '<'], to: 'Bergen', times: '04:49 05:52 06:34 07:25 08:33 09:26 10:16 11:27 15:31 15:57 18:10 19:15 21:08 23:03' },
        { stops: ['<', 'Voss'], times: '00:03 01:53 07:07 08:18 09:04 10:47 13:34 15:43 16:34 18:46 19:50 20:47 21:57 22:52' },
      ],
    },
    {
      id: 'R40', mode: 'rail', vehicle: 'class75', tracks: ['2', '3', '1'], pace: 18,
      runs: [
        { stops: ['<', 'Voss', '>'], to: 'Myrdal', times: '09:41/09:50 11:58/12:04 14:39/14:41 17:49/17:52' },
        { stops: ['>', 'Voss', '<'], to: 'Bergen', times: '12:55/13:02 14:03/14:07 16:51/16:57 19:44/19:51' },
      ],
    },
    {
      id: 'F4', mode: 'rail', vehicle: 'bergenLine', tracks: ['1', '2'], pace: 20,
      runs: [
        { stops: ['<', 'Voss', '>'], to: 'Oslo S', times: '00:20/00:27 07:24/07:28 09:17/09:19 12:58/13:03 16:50/16:55' },
        { stops: ['>', 'Voss', '<'], to: 'Bergen', times: '05:05/05:08 12:03/12:05 13:48/13:52 17:51/18:00 20:08/20:11 22:02/22:05' },
      ],
    },
    {
      id: '950', mode: 'bus', vehicle: 'skyss', pace: 18,
      runs: [
        { stops: ['Voss stasjon', 'Skulestadmo', 'Æn', '>'], to: 'Gudvangen', takes: [0, 7, 10, null], times: '07:20 08:30 10:10 12:10 13:05 13:40 15:50' },
        { stops: ['>', 'Æn', 'Skulestadmo', 'Voss stasjon'], takes: [null, 0, 4, 12], times: '07:02 08:07 10:02 14:07 14:46 17:36' },
      ],
    },
  ],
};
export default timetable;
