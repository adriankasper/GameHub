// Small line drawings for numbers and orders. They take the colour of the text around them
const DRAWINGS = {
	materials: 'M3 7.500l9-4.500 9 4.500v9l-9 4.500-9-4.500zM3 7.500l9 4.500 9-4.500M12 12v9',
	power: 'M13 2.500L5 14h6l-1 7.500L19 10h-6z',
	army: 'M2.500 15h16l-2 4.500h-12zM6 15v-4.500h8V15M14 12h8',
	attack: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14M12 2v6M12 16v6M2 12h6M16 12h6',
	move: 'M4 12h15M13 6l6 6-6 6',
	defend: 'M12 3l8 3v5c0 5-3.500 8-8 10-4.500-2-8-5-8-10V6z',
	retreat: 'M9 4.500L4 9.500l5 5M4 9.500h10.500a5 5 0 0 1 0 10H11',
	stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM8 12h8',
	bombard: 'M3 19C4 8 14 4 18 14M13.500 11.500l4.500 3 2.500-5M13 20h9',
	collect: 'M5 3.500v9a7 7 0 0 0 14 0v-9h-4v9a3 3 0 0 1-6 0v-9zM5 8h4M15 8h4',
	unload: 'M12 3v11M7 9.500l5 5 5-5M4 15v5.500h16V15',
	mode: 'M3 9h4l5-4v14l-5-4H3zM16 9.500l5 5M21 9.500l-5 5',
	destruct: 'M12 2l2.500 5.500L20.500 6l-2.500 5.500 4 3.500-6 1-1.500 5.500-4-4-5 2.500 1-6L1.500 11l6-1.500z',
	volume: 'M3 9h4l5-4v14l-5-4H3zM15.500 9a4.200 4.200 0 0 1 0 6M18.500 6a8.500 8.500 0 0 1 0 12',
	rally: 'M6 21V3.500M6 4.500h13l-3.500 4 3.500 4H6',
	repeat: 'M4 11a7.500 7.500 0 0 1 13-5l2.500 3M20 4v5h-5M20 13a7.500 7.500 0 0 1-13 5l-2.500-3M4 20v-5h5',
	pause: 'M8 5v14M16 5v14'
}

export const symbol = name => `<svg class="wi-symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="${DRAWINGS[name]}"/></svg>`
