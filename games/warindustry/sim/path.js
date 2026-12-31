// A* over the battlefield grid
import {MAP, TERRAIN_SPEED} from '../data.js'
import {CELLS, cellAt, cellX, cellZ} from './grid.js'

const {cols, rows, cell} = MAP
const FASTEST = 1 / Math.max(...TERRAIN_SPEED)
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

// Reused between searches, a stamp marks which entries belong to the current one
const cost = new Float64Array(CELLS)
const from = new Int32Array(CELLS)
const opened = new Uint32Array(CELLS)
const closed = new Uint32Array(CELLS)
let stamp = 0

function push(heap, item) {
	let i = heap.push(item) - 1
	while (i > 0) {
		const parent = (i - 1) >> 1
		if (heap[parent].f <= item.f) {
			break
		}
		heap[i] = heap[parent]
		i = parent
	}
	heap[i] = item
}

function pop(heap) {
	const top = heap[0]
	const last = heap.pop()
	if (heap.length) {
		let i = 0
		for (;;) {
			let child = i * 2 + 1
			if (child >= heap.length) {
				break
			}
			if (child + 1 < heap.length && heap[child + 1].f < heap[child].f) {
				child++
			}
			if (heap[child].f >= last.f) {
				break
			}
			heap[i] = heap[child]
			i = child
		}
		heap[i] = last
	}
	return top
}

// weight(i) is the price of crossing a cell, Infinity if it can't be entered. Returns cells or null
export function search(weight, start, goal, cheapest = FASTEST) {
	stamp++
	const goalC = goal % cols
	const goalR = Math.floor(goal / cols)
	const estimate = i => {
		const dc = Math.abs(i % cols - goalC)
		const dr = Math.abs(Math.floor(i / cols) - goalR)
		return (Math.max(dc, dr) + 0.414 * Math.min(dc, dr)) * cheapest
	}
	const heap = []
	cost[start] = 0
	from[start] = -1
	opened[start] = stamp
	push(heap, {i: start, f: estimate(start)})
	while (heap.length) {
		const {i} = pop(heap)
		if (i === goal) {
			const cells = []
			for (let at = goal; at >= 0; at = from[at]) {
				cells.push(at)
			}
			return cells.reverse()
		}
		if (closed[i] === stamp) {
			continue
		}
		closed[i] = stamp
		const c = i % cols
		const r = Math.floor(i / cols)
		for (const [dc, dr] of NEIGHBOURS) {
			if (c + dc < 0 || c + dc >= cols || r + dr < 0 || r + dr >= rows) {
				continue
			}
			const next = i + dr * cols + dc
			const price = weight(next)
			if (price === Infinity || closed[next] === stamp) {
				continue
			}
			// No squeezing diagonally past a blocked corner
			if (dc && dr && (weight(i + dc) === Infinity || weight(i + dr * cols) === Infinity)) {
				continue
			}
			const total = cost[i] + price * (dc && dr ? 1.414 : 1)
			if (opened[next] !== stamp || total < cost[next]) {
				opened[next] = stamp
				cost[next] = total
				from[next] = i
				push(heap, {i: next, f: total + estimate(next)})
			}
		}
	}
	return null
}

export function nearestFree(blocked, i) {
	if (!blocked[i]) {
		return i
	}
	let best = i
	let bestD = Infinity
	for (let n = 0; n < CELLS; n++) {
		const d = Math.hypot(cellX(n) - cellX(i), cellZ(n) - cellZ(i))
		if (!blocked[n] && d < bestD) {
			best = n
			bestD = d
		}
	}
	return best
}

// What driving straight between two points costs, or Infinity if something is in the way
function straightCost(weight, a, b) {
	const dx = cellX(b) - cellX(a)
	const dz = cellZ(b) - cellZ(a)
	const length = Math.hypot(dx, dz)
	const steps = Math.ceil(length)
	let total = 0
	for (let s = 0; s <= steps; s++) {
		const x = cellX(a) + dx * s / steps
		const z = cellZ(a) + dz * s / steps
		// Half a metre to each side keeps wheels out of the water
		const side = 0.5 / length
		const price = Math.max(weight(cellAt(x - dz * side, z + dx * side)), weight(cellAt(x + dz * side, z - dx * side)))
		if (price === Infinity) {
			return Infinity
		}
		total += price * length / (steps + 1) / cell
	}
	return total
}

// Metres of detour that are better than one under fire
const DETOUR = 8

// Waypoints from one position to another as [x, z] pairs, or null if there is no way.
// avoid: circles {x, z, r} to drive around, unless the goal is inside
export function findPath(terrain, blocked, x, z, toX, toZ, avoid = []) {
	const risk = i => avoid.some(a => Math.hypot(cellX(i) - a.x, cellZ(i) - a.z) < a.r) ? DETOUR : 1
	const weight = i => blocked[i] ? Infinity : risk(i) / TERRAIN_SPEED[terrain[i]]
	const wanted = cellAt(toX, toZ)
	const goal = nearestFree(blocked, wanted)
	const cells = search(weight, nearestFree(blocked, cellAt(x, z)), goal)
	if (!cells) {
		return null
	}
	// Straighten the zigzag, as long as that isn't slower than following the cells
	const points = []
	let at = 0
	while (at < cells.length - 1) {
		let next = at + 1
		let along = 0
		for (let j = at + 1; j < cells.length && j - at < 24; j++) {
			const diagonal = cells[j] % cols !== cells[j - 1] % cols && Math.abs(cells[j] - cells[j - 1]) > 1
			along += weight(cells[j]) * (diagonal ? 1.414 : 1)
			if (straightCost(weight, cells[at], cells[j]) <= along * 1.05) {
				next = j
			}
		}
		at = next
		points.push([cellX(cells[at]), cellZ(cells[at])])
	}
	if (goal === wanted) {
		points.pop()
		points.push([toX, toZ])
	}
	return points
}
