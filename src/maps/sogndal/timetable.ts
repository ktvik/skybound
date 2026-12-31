import { every, type Timetable } from '../common/timetable';

const timetable: Timetable = {
  source: 'Norled 1044 Mannheller–Fodnes (Entur data by way of havspor.no); express boat 890 Bergen–Sogndal, winter',
  lines: [
    {
      id: '1044', mode: 'ferry', pace: 7,
      runs: [
        { stops: ['Fodnes', 'Mannheller'], takes: [0, 15], times: `${every('00:30', '05:30', 60)} ${every('06:00', '22:40', 20)} 23:30` },
        { stops: ['Mannheller', 'Fodnes'], takes: [0, 15], times: `${every('00:00', '05:00', 60)} 05:40 ${every('06:00', '22:20', 20)} 23:00` },
      ],
    },
    {
      id: '890', mode: 'ferry', pace: 15,
      runs: [
        { stops: ['Sogndal', '<'], to: 'Bergen', times: '07:05' },
        { stops: ['<', 'Sogndal'], times: '21:45' },
      ],
    },
  ],
};
export default timetable;
