// The battlefield grid, shared by the simulation and the screen
import {MAP} from '../data.js'

export const FIELD = 0
export const FOREST = 1
export const ROAD = 2
export const LAKE = 3

const {cols, rows, cell} = MAP
export const WIDTH = cols * cell
export const DEPTH = rows * cell
export const CELLS = cols * rows

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
// The nearest point that is still on the map
export const inside = (x, z) => ({x: clamp(x, 1 - WIDTH / 2, WIDTH / 2 - 1), z: clamp(z, 1 - DEPTH / 2, DEPTH / 2 - 1)})
export const cellAt = (x, z) =>
	clamp(Math.floor((z + DEPTH / 2) / cell), 0, rows - 1) * cols + clamp(Math.floor((x + WIDTH / 2) / cell), 0, cols - 1)
export const cellX = i => (i % cols + 0.5) * cell - WIDTH / 2
export const cellZ = i => (Math.floor(i / cols) + 0.5) * cell - DEPTH / 2

export function eachCellNear(x, z, radius, visit) {
	const c1 = Math.max(0, Math.floor((x - radius + WIDTH / 2) / cell))
	const c2 = Math.min(cols - 1, Math.floor((x + radius + WIDTH / 2) / cell))
	const r1 = Math.max(0, Math.floor((z - radius + DEPTH / 2) / cell))
	const r2 = Math.min(rows - 1, Math.floor((z + radius + DEPTH / 2) / cell))
	for (let r = r1; r <= r2; r++) {
		for (let c = c1; c <= c2; c++) {
			const i = r * cols + c
			const d = Math.hypot(cellX(i) - x, cellZ(i) - z)
			if (d <= radius) {
				visit(i, d)
			}
		}
	}
}

// The signed shortest turn from one angle to another
export function angleTo(from, to) {
	const d = (to - from) % (Math.PI * 2)
	return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d
}
