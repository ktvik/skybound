/** Sorts of points of interest: colour of the badge and a 24 px line drawing. Names are the texts `poi.<sort>`. */
export interface PoiSort { color: string; icon: string; /** Lower goes first where badges would collide. */ rank: number }

export const POI: Record<string, PoiSort> = {
  church: { color: '#6b3fa0', rank: 1, icon: 'M12 3v6M9.5 5.5h5M6 20v-7l6-4 6 4v7zM12 20v-4' },
  lighthouse: { color: '#c0392b', rank: 0, icon: 'M9.5 9h5l1.5 12H8zM9.5 9V6L12 4l2.5 2v3M3.5 6l3 .8M20.5 6l-3 .8M9 14h6' },
  view: { color: '#0b7a75', rank: 1, icon: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 .01 0z' },
  peak: { color: '#6d4c33', rank: 4, icon: 'M3 19l6-11 4 6 2-3 6 8z' },
  waterfall: { color: '#1f78b4', rank: 3, icon: 'M5 5h14M8 5v8M12 5v10M16 5v8M5 18c2-2 3.5-2 5 0s3.5 2 5 0 3-1.5 4 0' },
  museum: { color: '#a0522d', rank: 1, icon: 'M4 9l8-5 8 5zM6 9v8M10 9v8M14 9v8M18 9v8M4 20h16' },
  sight: { color: '#b8860b', rank: 3, icon: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z' },
  hut: { color: '#8c3b2a', rank: 2, icon: 'M3 12l9-7 9 7M6 10v9h12v-9M10.5 19v-5h3v5' },
  hotel: { color: '#4a5b8c', rank: 4, icon: 'M4 6v13M4 15h16v4M20 15v-3a3 3 0 0 0-3-3H9v6M6.5 11h.01' },
  camp: { color: '#3d7a3a', rank: 5, icon: 'M12 5L3 19h18zM12 12l-3.5 7M12 12l3.5 7' },
  school: { color: '#c7762b', rank: 5, icon: 'M2 9l10-5 10 5-10 5zM6 11.5V16c3.5 3 8.5 3 12 0v-4.5' },
  sport: { color: '#3b8f5a', rank: 5, icon: 'M12 4a8 8 0 1 0 .01 0zM4 12h16M12 4c-4 5-4 11 0 16M12 4c4 5 4 11 0 16' },
  bridge: { color: '#5a6670', rank: 2, icon: 'M2 15h20M5 15V8M19 15V8M5 8c3 6 11 6 14 0M9 12v3M15 12v3' },
  station: { color: '#2b3f52', rank: 2, icon: 'M7 4h10a2 2 0 0 1 2 2v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2zM5 11h14M8 17l-2 3M16 17l2 3' },
  bus: { color: '#3d7a2c', rank: 3, icon: 'M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2zM4 11h16M6 16v3M18 16v3M7.5 13.8h.01M16.5 13.8h.01' },
  ferry: { color: '#14607a', rank: 1, icon: 'M3 14h18l-2.5 5h-13zM6 14V9h12v5M10 9V5h4v4' },
  harbour: { color: '#14607a', rank: 2, icon: 'M12 8v12M12 4a2 2 0 1 0 .01 0zM8 11h8M4 13c0 4 3.5 7 8 7s8-3 8-7' },
  airfield: { color: '#0a72d8', rank: 0, icon: 'M12 3v18M12 9l9 5M12 9l-9 5M12 18l3 2.5M12 18l-3 2.5' },
  lift: { color: '#7a2f8f', rank: 2, icon: 'M3 8l18-4M12 6v4M7 10h10v9H7zM7 14h10' },
  ski: { color: '#2f6fd0', rank: 3, icon: 'M4 20L18 6M8 20L21 9M7 6l3 3' },
  industry: { color: '#59626b', rank: 3, icon: 'M3 20V10l6 4v-4l6 4V4h4v16z' },
  hamlet: { color: '#7d5a3c', rank: 3, icon: 'M3 12l5-4 5 4v7H3zM13 13l4-3 4 3v6h-8' },
};
