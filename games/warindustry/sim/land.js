// How explored land travels to the players
import {MAP} from '../data.js'
import {CELLS, cellAt} from './grid.js'

// Land this many cells beyond what was explored is sent along, marked as unexplored. The fog still hides it.
// Without it shores, forests and roads would change shape while they are being uncovered
export const MARGIN = 6
const BEYOND = 4
// Everything is sent whole to someone new. Later only rows that changed, and all others in turn in case something got lost
const PARTS = 10
const WHOLE = 10

const {cols, rows} = MAP

export function countRows(known) {
	const counts = new Array(rows).fill(0)
	for (let i = 0; i < CELLS; i++) {
		if (known[i]) {
			counts[Math.floor(i / cols)]++
		}
	}
	return counts
}

// before: what countRows said for the last view. n: how many views this person already got
export function pickRows(counts, before, n) {
	const changed = counts.map((count, r) => count !== before?.[r])
	return counts.map((_, r) => r).filter(r =>
		n < WHOLE || r % PARTS === n % PARTS || changed.slice(Math.max(0, r - MARGIN), r + MARGIN + 1).includes(true))
}

// One row as runs of equal cells, such as a120b7: a is unknown, b to e are explored terrain, f to i lie beyond
function packRow(terrain, known, r) {
	const near = new Uint8Array(cols)
	for (let k = Math.max(0, r - MARGIN); k <= Math.min(rows - 1, r + MARGIN); k++) {
		for (let c = 0; c < cols; c++) {
			near[c] |= known[k * cols + c] ? 1 : 0
		}
	}
	let text = ''
	let last = -1
	let run = 0
	// The last explored column, looking back and ahead
	let back = -Infinity
	let ahead = -1
	for (let c = 0; c < cols; c++) {
		back = near[c] ? c : back
		while (ahead < c || ahead < cols && !near[ahead]) {
			ahead++
		}
		const i = r * cols + c
		const code = known[i] || (c - back <= MARGIN || ahead < cols && ahead - c <= MARGIN ? terrain[i] + 1 + BEYOND : 0)
		if (code !== last) {
			text += run ? String.fromCharCode(97 + last) + run : ''
			last = code
			run = 0
		}
		run++
	}
	return text + String.fromCharCode(97 + last) + run
}

export const packRows = (terrain, known, list) => Object.fromEntries(list.map(r => [r, packRow(terrain, known, r)]))

// Calls visit(column, known, land) for each cell. known is 0 for cells that only lie beyond the explored land
export function readRow(text, visit) {
	let c = 0
	for (const [, letter, run] of text.matchAll(/([a-i])(\d+)/g)) {
		const code = letter.charCodeAt(0) - 97
		for (const end = c + +run; c < end; c++) {
			visit(c, code > BEYOND ? 0 : code, code > BEYOND ? code - BEYOND : code)
		}
	}
}

// The parts of the roads that lie on land the player gets in these rows
export function pickRoads(roads, packed) {
	const cells = {}
	return roads.filter(p => {
		const i = cellAt(p.at(-2), p.at(-1))
		const r = Math.floor(i / cols)
		if (!packed[r]) {
			return false
		}
		if (!cells[r]) {
			cells[r] = new Uint8Array(cols)
			readRow(packed[r], (c, known, land) => cells[r][c] = land)
		}
		return cells[r][i % cols]
	})
}
