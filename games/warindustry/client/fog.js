// The player's own fog. The host only sends what is visible, this just draws the edges of it
import {HQ, MAP, STRUCTURES, UNFINISHED, VEHICLES} from '../data.js'
import {CELLS, eachCellNear} from '../sim/grid.js'

const UNKNOWN = 235
const REMEMBERED = 120

export function createFog(canvas) {
	const c = canvas.getContext('2d')
	const image = c.createImageData(MAP.cols, MAP.rows)
	const shade = new Float32Array(CELLS).fill(UNKNOWN)
	const lit = new Uint8Array(CELLS)
	for (let i = 0; i < CELLS; i++) {
		image.data.set([22, 29, 27, UNKNOWN], i * 4)
	}

	return {
		reset: () => shade.fill(UNKNOWN),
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
				if (f.over) {
					light(f.tx, f.tz, VEHICLES.recon.flight.vision)
				}
			}
		},
		draw(known, dt, over) {
			const k = 1 - Math.exp(-dt * 7)
			for (let i = 0; i < CELLS; i++) {
				const goal = !known[i] ? UNKNOWN : lit[i] || over ? 0 : REMEMBERED
				shade[i] += (goal - shade[i]) * k
				image.data[i * 4 + 3] = shade[i]
			}
			c.putImageData(image, 0, 0)
		}
	}
}
