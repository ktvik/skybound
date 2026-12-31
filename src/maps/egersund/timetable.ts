import type { Timetable } from '../common/timetable';

const timetable: Timetable = {
  source: 'Go-Ahead Nordic from 13 December 2026 (Entur data by way of togspor.no); Kolumbus 83 and 93',
  lines: [
    {
      // The Jæren line starts and ends here, on track 1.
      id: 'L5', mode: 'rail', vehicle: 'class72', tracks: ['1', '3'], pace: 27,
      runs: [
        { stops: ['Egersund', '<'], to: 'Stavanger', times: '04:39 05:05 05:40 06:15 06:47 07:17 08:17 09:16 10:19 11:20 12:17 13:15 14:19 14:50 15:19 15:49 16:19 16:49 17:20 18:18 19:20 20:19 21:22 22:22 23:19' },
        { stops: ['<', 'Egersund'], times: '00:05 01:05 05:55 06:30 07:02 08:05 09:04 10:05 11:04 12:06 13:04 14:03 14:34 15:05 15:34 16:04 16:34 17:04 17:35 18:08 19:04 20:06 21:06 22:05 23:05' },
      ],
    },
    {
      // Through trains of the Sørland line, on track 2. The night trains are drawn by a locomotive.
      id: 'F5', mode: 'rail', vehicle: 'class73', tracks: ['2', '3'], pace: 21,
      runs: [
        { stops: ['<', 'Egersund', '>'], to: 'Oslo S', times: '05:29/05:31 07:40/07:41 11:17/11:18 13:39/13:40 17:16/17:17' },
        { stops: ['<', 'Egersund', '>'], to: 'Kristiansand', times: '20:33/20:34' },
        { stops: ['<', 'Egersund', '>'], to: 'Oslo S', times: '23:17/23:18', vehicle: 'sleeperSouth' },
        { stops: ['>', 'Egersund', '<'], to: 'Stavanger', times: '11:07 14:07 16:35 18:14 20:07 22:09' },
        { stops: ['>', 'Egersund', '<'], to: 'Stavanger', times: '06:03', vehicle: 'sleeperSouth' },
      ],
    },
    {
      id: '83', mode: 'bus', vehicle: 'kolumbus', pace: 13,
      runs: [{ stops: ['Egersund bussterminal', 'Egersund stasjon', 'Eigerøy bru', 'Leidland', '>'], to: 'Østebrød', takes: [0, 2, 6, 8, null], times: '05:35 06:15 06:40 07:09 07:20 08:25 10:06 14:50 16:25 17:25' }],
    },
    {
      id: '83', route: '83 Hovland', mode: 'bus', vehicle: 'kolumbus', pace: 11,
      runs: [{ stops: ['<', 'Hovland', 'Eigerøy bru', 'Egersund stasjon', 'Egersund bussterminal'], takes: [null, 0, 8, 12, 14], times: '06:06 10:37 15:37 16:56 17:56' }],
    },
    {
      id: '93', mode: 'bus', vehicle: 'kolumbus', pace: 17,
      runs: [
        { stops: ['Egersund bussterminal', 'Egersund stasjon', 'Tengs', 'Kleivane', 'Bjerkreim', 'Vikeså'], takes: [0, 2, 4, 12, 25, 33], times: '07:19 13:00 14:39 15:34' },
        { stops: ['Vikeså', 'Bjerkreim', 'Kleivane', 'Tengs', 'Egersund stasjon', 'Egersund bussterminal'], takes: [0, 7, 19, 27, 30, 32], times: '06:18 07:50 13:58' },
      ],
    },
  ],
};
export default timetable;
