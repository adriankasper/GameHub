// The player's own fog. The host only sends what is visible, this just draws the edges of it
import {HQ, MAP, STRUCTURES, UNFINISHED, VEHICLES} from '../data.js'
import {CELLS, clamp, eachCellNear} from '../sim/grid.js'

// How dark both kinds are on the minimap
const UNKNOWN = 235
const REMEMBERED = 120

const {cols, rows} = MAP
const BLUR = [1, 2, 3, 2, 1].map(w => w / 9)

// canvas is for the minimap. cover is for the battlefield, see mist.js
export function createFog() {
	const canvas = document.createElement('canvas')
	canvas.width = cols
	canvas.height = rows
	const c = canvas.getContext('2d')
	const image = c.createImageData(cols, rows)
	const lit = new Uint8Array(CELLS)
	// From 0 to 1, moving smoothly: out of sight, and never explored
	const layers = [new Float32Array(CELLS).fill(1), new Float32Array(CELLS).fill(1)]
	const cover = new Uint8Array(CELLS * 2)
	const half = new Float32Array(CELLS)
	let drawn = false
	for (let i = 0; i < CELLS; i++) {
		image.data.set([22, 29, 27, UNKNOWN], i * 4)
	}

	// Without this the cells of the map would show as steps in the clouds
	function soften(layer, channel) {
		for (let r = 0; r < rows; r++) {
			for (let x = 0; x < cols; x++) {
				let sum = 0
				for (let n = -2; n <= 2; n++) {
					sum += layer[r * cols + clamp(x + n, 0, cols - 1)] * BLUR[n + 2]
				}
				half[r * cols + x] = sum
			}
		}
		for (let r = 0; r < rows; r++) {
			for (let x = 0; x < cols; x++) {
				let sum = 0
				for (let n = -2; n <= 2; n++) {
					sum += half[clamp(r + n, 0, rows - 1) * cols + x] * BLUR[n + 2]
				}
				cover[(r * cols + x) * 2 + channel] = Math.round(sum * 255)
			}
		}
	}

	return {
		canvas, cover,
		reset() {
			layers.forEach(layer => layer.fill(1))
			drawn = false
		},
		look(view) {
			// Spectators get what either player sees
			const all = view.side < 0
			lit.fill(0)
			const light = (x, z, r) => eachCellNear(x, z, r, i => lit[i] = 1)
			for (const u of view.units) {
				if (all || u.owner === view.side) {
					light(u.x, u.z, VEHICLES[u.type].vision)
				}
			}
			for (const s of view.sites) {
				if (s.side === 'mine' || all && s.side === 'enemy') {
					light(s.x, s.z, s.status === 'active' ? STRUCTURES[s.kind].vision : UNFINISHED.vision)
				}
			}
			for (const hq of view.hqs) {
				if (all || hq.owner === view.side) {
					light(hq.x, hq.z, HQ.vision)
				}
			}
			for (const f of view.flights) {
				if (f.sight) {
					light(f.tx, f.tz, f.sight)
				}
			}
		},
		// Returns whether anything changed
		draw(known, dt, over) {
			const k = 1 - Math.exp(-dt * 7)
			const [away, unknown] = layers
			let changed = false
			const move = (layer, i, goal) => {
				if (layer[i] !== goal) {
					const next = layer[i] + (goal - layer[i]) * k
					layer[i] = Math.abs(goal - next) < 0.004 ? goal : next
					changed = true
				}
			}
			for (let i = 0; i < CELLS; i++) {
				move(away, i, lit[i] || over ? 0 : 1)
				move(unknown, i, known[i] ? 0 : 1)
				image.data[i * 4 + 3] = UNKNOWN * unknown[i] + REMEMBERED * away[i] * (1 - unknown[i])
			}
			if (changed || !drawn) {
				drawn = true
				layers.forEach(soften)
				c.putImageData(image, 0, 0)
				return true
			}
			return false
		}
	}
}
