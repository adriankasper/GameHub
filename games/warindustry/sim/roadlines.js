// Finds the middle lines of the roads in the cells of the map, so they can be drawn as curves instead of squares.
// Done once for the whole map: worked out from the explored part alone, roads would move around while exploring
import {MAP} from '../data.js'
import {CELLS, ROAD, cellX, cellZ} from './grid.js'

const {cols, rows, cell} = MAP
// Around a cell, clockwise from above
const AROUND = [-cols, -cols + 1, 1, cols + 1, cols, cols - 1, -1, -cols - 1]
// How many steps to both sides are averaged. Takes the corners out of the grid
const SMOOTH = 6
// Shorter dead ends are only bumps in the outline
const STUB = 3
// Two roads are one if they meet at least this straight, as the cosine of the turn
const STRAIGHT = 0.5
// Metres between the points that are sent to the players
const APART = 6
// How far the tyre tracks of a crossing reach into its roads
const ARM = 9

// Roads are two cells wide, so their middle is wherever four road cells meet
function findMiddles(terrain) {
	const road = i => terrain[i] === ROAD
	const mask = new Uint8Array(CELLS)
	for (let i = 0; i < CELLS - cols; i++) {
		// The outermost cells are left out, so neighbours always exist
		const c = i % cols
		if (c > 0 && c < cols - 2 && i > cols && road(i) && road(i + 1) && road(i + cols) && road(i + cols + 1)) {
			mask[i] = 1
		}
	}
	return mask
}

// Zhang-Suen thinning: where roads run side by side only one line is left
function thin(mask) {
	let left = [...mask.keys()].filter(i => mask[i])
	for (let changed = true; changed;) {
		changed = false
		for (const [a, b] of [[[0, 2, 4], [2, 4, 6]], [[0, 2, 6], [0, 4, 6]]]) {
			const canGo = i => {
				const near = AROUND.map(d => mask[i + d] ?? 0)
				const count = near.reduce((sum, n) => sum + n, 0)
				const starts = near.filter((n, k) => !n && near[(k + 1) % 8]).length
				// With two neighbours it is the end of a road, which has to stay
				return count >= 3 && count <= 6 && starts === 1 && a.some(k => !near[k]) && b.some(k => !near[k])
			}
			// Asked again before each one goes, or diagonal roads would disappear from both sides at once
			for (const i of left.filter(canGo)) {
				if (canGo(i)) {
					mask[i] = 0
					changed = true
				}
			}
			left = left.filter(i => mask[i])
		}
	}
	return left
}

// Diagonal neighbours only count if there is no way around the corner
const neighbours = (mask, i) => AROUND.filter((d, k) =>
	mask[i + d] && (k % 2 === 0 || !mask[i + AROUND[k - 1]] && !mask[i + AROUND[(k + 1) % 8]])).map(d => i + d)

// Follows the lines from crossing to crossing
function trace(mask, nodes) {
	const links = new Map(nodes.map(i => [i, neighbours(mask, i)]))
	const used = new Set()
	const lines = []
	const follow = (from, to) => {
		const line = [from]
		while (true) {
			used.add(`${from} ${to}`).add(`${to} ${from}`)
			line.push(to)
			const next = links.get(to).find(n => n !== from && !used.has(`${to} ${n}`))
			if (links.get(to).length !== 2 || next === undefined) {
				return line
			}
			from = to
			to = next
		}
	}
	// Crossings and ends first, whatever is left are closed circles
	for (const i of [...nodes.filter(n => links.get(n).length !== 2), ...nodes]) {
		for (const n of links.get(i)) {
			if (!used.has(`${i} ${n}`)) {
				lines.push(follow(i, n))
			}
		}
	}
	const isEnd = i => links.get(i).length === 1
	return lines.filter(line => line.length > STUB || !(isEnd(line[0]) || isEnd(line.at(-1))))
}

// At a crossing the straightest way through becomes one line, and the others lead up to it
function join(lines) {
	const heading = line => {
		const far = line[Math.min(line.length - 1, 5)]
		const x = cellX(far) - cellX(line[0])
		const z = cellZ(far) - cellZ(line[0])
		const d = Math.hypot(x, z) || 1
		return [x / d, z / d]
	}
	for (const node of new Set(lines.flatMap(line => [line[0], line.at(-1)]))) {
		const here = lines.filter(line => (line[0] === node) !== (line.at(-1) === node))
		const away = here.map(line => line[0] === node ? line : [...line].reverse())
		let best = null
		let straightest = -STRAIGHT
		for (let a = 0; a < away.length; a++) {
			for (let b = a + 1; b < away.length; b++) {
				const [p, q] = [heading(away[a]), heading(away[b])]
				const turn = p[0] * q[0] + p[1] * q[1]
				if (turn < straightest) {
					straightest = turn
					best = [a, b]
				}
			}
		}
		if (best) {
			const [a, b] = best
			lines = lines.filter(line => line !== here[a] && line !== here[b])
			lines.push([...away[a].slice(1).reverse(), ...away[b]])
		}
	}
	return lines
}

function smooth(points) {
	return points.map((p, i) => {
		// Both ends stay where they are
		const reach = Math.min(SMOOTH, i, points.length - 1 - i)
		let [x, z, total] = [0, 0, 0]
		for (let n = -reach; n <= reach; n++) {
			const weight = reach + 1 - Math.abs(n)
			x += points[i + n][0] * weight
			z += points[i + n][1] * weight
			total += weight
		}
		return [x / total, z / total]
	})
}

// Returns lines as lists of [x, z], and the places where they meet
export function roadLines(terrain) {
	const mask = findMiddles(terrain)
	const lines = join(trace(mask, thin(mask)))
	const at = i => [cellX(i) + cell / 2, cellZ(i) + cell / 2]
	const smoothed = lines.map(line => smooth(smooth(line.map(at))))
	// A side road has to reach the main road where that is after smoothing
	const ends = lines.flatMap((line, n) => [[line[0], n, 0], [line.at(-1), n, line.length - 1]])
	const crossings = []
	for (const [node, n, end] of ends) {
		const through = lines.findIndex((line, m) => m !== n && line.includes(node))
		if (through >= 0) {
			const spot = smoothed[through][lines[through].indexOf(node)]
			const [dx, dz] = [spot[0] - smoothed[n][end][0], spot[1] - smoothed[n][end][1]]
			const last = Math.min(8, lines[n].length)
			for (let k = 0; k < last; k++) {
				const p = smoothed[n][end ? end - k : k]
				p[0] += dx * (1 - k / last)
				p[1] += dz * (1 - k / last)
			}
			crossings.push(spot)
		}
	}
	return {lines: smoothed, crossings}
}

// Adding 0 turns -0 into 0, which JSON can't tell apart
const short = n => Math.round(n * 100) / 100 + 0

// Where the roads of a crossing are a few metres away from it, and in which direction they leave
function findArms(lines, [x, z]) {
	const arms = []
	for (const line of lines) {
		// Another crossing nearby may have moved the end of a road a little
		const far = line.map(p => Math.hypot(p[0] - x, p[1] - z))
		const at = far.indexOf(Math.min(...far))
		for (const way of far[at] < 2.5 ? [-1, 1] : []) {
			let length = 0
			let i = at
			while (line[i + way] && length < ARM) {
				length += Math.hypot(line[i + way][0] - line[i][0], line[i + way][1] - line[i][1])
				i += way
			}
			if (length > ARM / 2) {
				const before = line[i - way]
				arms.push([Math.atan2(line[i][1] - before[1], line[i][0] - before[0]), ...line[i]])
			}
		}
	}
	return arms.slice(0, 5)
}

// Everything needed to draw the roads, in pieces that make sense on their own:
// [line, number, angle, metres from its start, metres to its end, x, z] for points along a road,
// and [angle, x, z of each road that leaves, x, z] for crossings
export function roadPoints(terrain) {
	const {lines, crossings} = roadLines(terrain)
	const points = lines.flatMap((line, n) => {
		const lengths = [0]
		for (let i = 1; i < line.length; i++) {
			lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
		}
		const whole = lengths.at(-1)
		const parts = Math.max(1, Math.round(whole / APART))
		return Array.from({length: parts + 1}, (_, k) => {
			const length = whole * k / parts
			const i = Math.max(1, lengths.findIndex(l => l >= length - 1e-6))
			const [a, b] = [line[i - 1], line[i]]
			const share = (length - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1)
			const [before, after] = [line[Math.max(0, i - 2)], line[Math.min(line.length - 1, i + 1)]]
			// How far a road goes on is nobody's business until it's explored
			const left = Math.min(whole - length, APART * 1.5)
			return [n, k, Math.atan2(after[1] - before[1], after[0] - before[0]), length, left, a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share].map(short)
		})
	})
	// Several roads can meet at the same spot
	const spots = new Map(crossings.map(spot => [spot.map(short).join(), [...findArms(lines, spot).flat(), ...spot].map(short)]))
	return [...points, ...spots.values()]
}
