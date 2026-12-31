// Everything that stands on the battlefield: the HQ and what is built on forward positions
import {THREE} from './scene.js'
import {CANVAS, CONCRETE, DARK, GLASS, LIGHT, OLIVE, PALE, STEEL, TYRE, WOOD, YELLOW, barrel, blink, crate, dish, drum, dye, glow, lattice, pane, sandbags, soldier, stripes, waving} from './pieces.js'

const FLOOR = 0x84877d
const RED = 0xff3b2e
const SPARK = 0xd6f0ff

const SIDES = [0, 1, 2, 3].map(n => n * Math.PI / 2)

export const PLACE_MODELS = {
	// Marks a rally point
	flag(rig) {
		rig.solid('pole', kit => {
			kit.tube(DARK, 0.7, 0.9, 0.3, 0, 0, 0)
			kit.tube(PALE, 0.11, 0.13, 6, 0, 0, 0)
			kit.ball(YELLOW, 0.2, 0, 6.05, 0)
		})
		waving(rig, 2.8, 1.6, 0.1, 5.1, 0)
	},
	hq(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			// Trodden concrete with a ramp towards the battlefield
			kit.taper(FLOOR, 11.2, 11.2, 10.7, 10.7, 0.5, 0, 0, 0)
			kit.taper(PALE, 3, 1.8, 3, 0.4, 0.5, 0, 0.02, 5.6, -0.6)
			for (const side of [-1, 1]) {
				stripes(kit, 1.5, 0.3, side * 2.6, 0.12, 5.52)
			}
			kit.taper(CONCRETE, 8.2, 8.2, 7.8, 7.8, 3.3, 0, 0.5, 0)
			kit.box(colour, 7.96, 0.42, 7.96, 0, 3.02, 0)
			// Buttresses on the corners and between the windows
			for (const a of [-1, 1]) {
				for (const b of [-1, 1]) {
					kit.taper(PALE, 1.5, 1.5, 1, 1, 3.5, a * 3.75, 0.5, b * 3.75)
					kit.taper(PALE, 0.5, 0.5, 0.36, 0.36, 2.5, a * 4.05, 0.5, b * 1.35)
				}
			}
			for (const turn of SIDES) {
				kit.at(0, 0, 0, turn, () => {
					for (const x of [-2.4, 2.4]) {
						pane(kit, 1.1, 0.5, x, 1.95, 3.98, 0)
					}
					if (turn % Math.PI) {
						pane(kit, 1.3, 0.5, 0, 1.95, 3.98, 0)
						kit.box(STEEL, 1.4, 0.8, 0.5, 0, 0.5, 4.2)
						for (let i = 0; i < 4; i++) {
							kit.box(DARK, 1.2, 0.06, 0.52, 0, 0.62 + i * 0.16, 4.22)
						}
					} else {
						// Steel doors under a roof, with a lamp above
						kit.box(DARK, 2.1, 2.1, 0.2, 0, 0.5, 4.02)
						for (const side of [-1, 1]) {
							kit.box(STEEL, 0.94, 1.95, 0.2, side * 0.49, 0.5, 4.08)
							kit.box(DARK, 0.08, 0.3, 0.1, side * 0.12, 1.35, 4.2)
							kit.beam(DARK, 0.06, [side * 1.2, 2.2, 4.1], [side * 1.2, 2.85, 5.2])
						}
						kit.box(colour, 2.9, 0.16, 1.4, 0, 2.8, 4.6)
						kit.box(LIGHT, 0.5, 0.12, 0.16, 0, 2.66, 4.3)
					}
				})
			}
			// The roof with a wall around it
			kit.box(PALE, 8.5, 0.3, 8.5, 0, 3.8, 0)
			kit.box(FLOOR, 7.6, 0.06, 7.6, 0, 4.1, 0)
			for (const turn of SIDES) {
				kit.at(0, 0, 0, turn, () => {
					for (const x of [-2.9, 0, 2.9]) {
						kit.box(CONCRETE, 2, 0.6, 0.35, x, 4.1, 4.05)
						kit.box(colour, 1.5, 0.3, 0.05, x, 4.22, 4.25)
					}
					kit.box(CONCRETE, 8.4, 0.3, 0.3, 0, 4.1, 4.05)
				})
			}
			// Where orders are given
			kit.taper(CONCRETE, 3.3, 2.8, 3.1, 2.6, 1.6, -2, 4.1, -2.2)
			kit.box(GLASS, 3.3, 0.55, 2.2, -2, 4.95, -2.2)
			kit.box(GLASS, 2.6, 0.55, 2.8, -2, 4.95, -2.2)
			kit.box(PALE, 3.5, 0.2, 3, -2, 5.7, -2.2)
			kit.box(colour, 3.2, 0.06, 2.7, -2, 5.9, -2.2)
			// Air conditioning, vents, supplies
			for (const [x, z] of [[2.9, -2.9], [2.9, -1.5]]) {
				kit.box(STEEL, 1.1, 0.75, 1, x, 4.1, z)
				kit.tube(DARK, 0.38, 0.38, 0.06, x, 4.85, z)
				kit.box(DARK, 0.06, 0.5, 0.8, x + 0.55, 4.2, z)
			}
			kit.tube(STEEL, 0.2, 0.2, 0.9, 1.4, 4.1, -3.3)
			kit.tube(DARK, 0.32, 0.2, 0.2, 1.4, 5, -3.3)
			crate(kit, OLIVE, 1.1, 0.6, 0.7, -3, 4.12, 0.9, 0.2)
			crate(kit, WOOD, 0.8, 0.5, 0.6, -3.05, 4.12, 1.8, -0.2)
			crate(kit, OLIVE, 0.8, 0.45, 0.6, -2.95, 4.75, 0.95, -0.1)
			soldier(kit, 2.9, 4.1, 0.9, Math.PI / 2)
			// Masts
			kit.tube(PALE, 0.07, 0.11, 6.2, 3.5, 4.1, 3.5)
			kit.tube(STEEL, 0.03, 0.08, 4.4, 3.6, 4.1, -3.7)
			for (const y of [6, 6.7, 7.4]) {
				kit.box(STEEL, 1.1, 0.05, 0.05, 3.6, y, -3.7)
			}
			// The tower of the gun
			kit.taper(CONCRETE, 3.4, 3.4, 2.7, 2.7, 1.9, 0, 4.1, 0)
			kit.box(colour, 2.95, 0.22, 2.95, 0, 5.45, 0)
			kit.tube(DARK, 1.45, 1.45, 0.2, 0, 6, 0)
			// Guards behind sandbags on both sides of the ramp
			for (const side of [-1, 1]) {
				sandbags(kit, side * 3.9, 4.6, 1.25, Math.PI / 2, 5, 3, 0.45)
				soldier(kit, side * 3.9, 0.95, 4.75)
				kit.beam(DARK, 0.05, [side * 3.7, 1.5, 4.9], [side * 3.7, 1.5, 5.9])
				drum(kit, 0x7a4038, side * 4.9, 0.5, -4.3)
				drum(kit, 0x4c5a3a, side * 4.9, 0.5, -3.6)
				crate(kit, OLIVE, 1.1, 0.7, 0.8, side * 4.75, 0.5, 0, 1.5)
			}
		})
		waving(rig, 2.5, 1.4, 3.55, 9.5, 3.5)
		blink(rig, [[3.6, 8.55, -3.7, RED], [3.5, 10.35, 3.5, RED]])

		const radar = rig.solid('radar', kit => {
			kit.tube(DARK, 0.09, 0.12, 0.5, 0, 0, 0)
			kit.box(PALE, 1.9, 0.42, 0.1, 0, 0.36, 0.1, 0, -0.15)
			kit.box(STEEL, 1.7, 0.06, 0.2, 0, 0.5, 0)
			kit.beam(DARK, 0.03, [0, 0.5, 0], [0, 0.55, 0.6])
		}, -2.8, 5.95, -2.9)
		rig.move(({time}) => radar.rotation.y = time * 1.6)

		// Six barrels that spin up when it fires
		const turret = rig.pivot(0, 6.2, 0)
		rig.solid('mount', kit => {
			kit.tube(STEEL, 1.05, 1.2, 0.35, 0, 0, 0)
			for (const side of [-1, 1]) {
				kit.profile(colour, [[-1, 0.3], [-0.8, 1.6], [0.35, 1.7], [0.9, 1], [0.8, 0.3]], 0.3, side * 0.72)
				kit.tube(DARK, 0.42, 0.42, 0.5, side * 1.15, 0.55, -0.35)
				kit.tube(YELLOW, 0.43, 0.43, 0.08, side * 1.15, 0.8, -0.35)
			}
			kit.box(DARK, 1.3, 0.8, 0.5, 0, 0.3, -0.95)
			kit.box(GLASS, 0.3, 0.3, 0.3, 0.72, 1.68, 0.05)
		}, 0, 0, 0, turret)
		const cradle = rig.pivot(0, 1.12, 0, turret)
		rig.move(({lift}) => cradle.rotation.x = -lift)
		rig.solid('housing', kit => {
			kit.box(STEEL, 0.8, 0.8, 1.3, 0, -0.4, 0)
			kit.box(DARK, 0.5, 0.3, 0.7, 0, 0.4, -0.15)
			kit.rod(DARK, 0.42, 0.42, 0.3, 0, 0, 0.75)
		}, 0, 0, 0, cradle)
		const barrels = barrel(rig, 'barrels', cradle, kit => {
			for (let i = 0; i < 6; i++) {
				const a = i / 6 * Math.PI * 2
				kit.rod(i % 2 ? 0x3c4240 : 0x2b2f2e, 0.075, 0.085, 2.5, Math.cos(a) * 0.23, Math.sin(a) * 0.23, 1.25, 'z', 7)
			}
			kit.rod(DARK, 0.12, 0.12, 2.3, 0, 0, 1.15, 'z', 6)
			for (const z of [0.5, 1.6, 2.35]) {
				kit.rod(STEEL, 0.34, 0.34, 0.12, 0, 0, z, 'z', 12)
			}
		}, [0, 0, 0.85], 2.6, 0.16)
		rig.move(({turned}) => barrels.rotation.z = turned)
		return turret
	},
	turret(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			kit.add(kit.shape('CylinderGeometry', 3.5, 3.7, 0.12, 20), 0x8f8460, 0, 0.06, 0)
			kit.add(kit.shape('CylinderGeometry', 2.15, 2.5, 1.1, 8), CONCRETE, 0, 0.6, 0, Math.PI / 8)
			kit.add(kit.shape('CylinderGeometry', 2.3, 2.3, 0.2, 8), PALE, 0, 1.2, 0, Math.PI / 8)
			kit.tube(DARK, 1.5, 1.5, 0.14, 0, 1.3, 0)
			for (let i = 0; i < 8; i++) {
				const a = i * Math.PI / 4
				kit.box(i % 2 ? colour : DARK, 0.8, 0.26, 0.08, Math.sin(a) * 2.17, 0.78, Math.cos(a) * 2.17, a)
			}
			// Sandbags with a way in at the back
			sandbags(kit, 0, 0, 3.05, Math.PI / 2, 9, 2, 0.08)
			sandbags(kit, 0, 0, 3.05, Math.PI * 1.02, 4, 2, 0.08)
			sandbags(kit, 0, 0, 3.05, -Math.PI * 0.02, 4, 2, 0.08)
			for (let i = 0; i < 3; i++) {
				kit.box(PALE, 1.1, 0.3 * (i + 1), 0.32, 0, 0.1, -3 + i * 0.32)
			}
			crate(kit, OLIVE, 1, 0.55, 0.6, -1.7, 0.1, -2.35, 0.5)
			crate(kit, OLIVE, 0.8, 0.45, 0.5, -1.65, 0.68, -2.35, 0.3)
			for (let i = 0; i < 4; i++) {
				kit.tube(0xb08a3c, 0.03, 0.1, 0.6, 1.4 + i * 0.24, 0.1, -2.45 + (i % 2) * 0.2)
			}
		})
		const turret = rig.pivot(0, 1.44, 0)
		rig.solid('mount', kit => {
			kit.tube(STEEL, 1.15, 1.3, 0.22, 0, 0, 0)
			kit.taper(colour, 2.2, 2.5, 1.5, 1.7, 0.95, 0, 0.2, -0.15, -0.1)
			kit.taper(dye(colour, 0.82), 1.7, 0.5, 1.4, 0.3, 0.7, 0, 0.25, 1.05, -0.06)
			kit.tube(dye(colour, 0.75), 0.36, 0.4, 0.2, -0.38, 1.15, -0.45)
			kit.tube(DARK, 0.27, 0.27, 0.03, -0.38, 1.34, -0.45)
			kit.box(DARK, 0.4, 0.3, 0.42, 0.4, 1.15, -0.2)
			kit.box(GLASS, 0.32, 0.2, 0.06, 0.4, 1.2, 0.02)
			for (const side of [-1, 1]) {
				kit.box(0xf0eee2, 0.03, 0.22, 0.5, side * 0.97, 0.5, -0.4, 0, 0, side * 0.33)
				kit.rod(LIGHT, 0.13, 0.13, 0.12, side * 0.95, 0.42, 0.92)
			}
			for (let i = 0; i < 4; i++) {
				kit.box(DARK, 0.9, 0.06, 0.05, 0, 0.42 + i * 0.13, -1.36 + i * 0.05)
			}
			kit.beam(DARK, 0.02, [0.7, 1, -0.8], [0.85, 2.8, -1])
		}, 0, 0, 0, turret)
		const cradle = rig.pivot(0, 0.62, 1.05, turret)
		rig.move(({lift}) => cradle.rotation.x = -lift)
		for (const n of [0, 1]) {
			barrel(rig, 'gun', cradle, kit => {
				kit.rod(DARK, 0.19, 0.22, 0.4, 0, 0, 0.1)
				kit.rod(0x3c4240, 0.1, 0.13, 2.1, 0, 0, 1.2)
				kit.rod(DARK, 0.15, 0.15, 0.3, 0, 0, 2.2)
			}, [n ? 0.42 : -0.42, 0, 0], 2.4, 0.5, n)
		}
		return turret
	},
	radio(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			kit.add(kit.shape('CylinderGeometry', 3.5, 3.7, 0.12, 20), 0x8f8460, 0, 0.06, 0)
			kit.box(FLOOR, 5.4, 0.18, 4, 0, 0.06, 0.3)
			// A cabin full of equipment
			kit.box(CONCRETE, 2.9, 1.7, 2.3, -0.9, 0.24, 0.3)
			kit.box(PALE, 3.15, 0.16, 2.55, -0.9, 1.94, 0.3)
			kit.box(colour, 3, 0.1, 2.4, -0.9, 2.1, 0.3)
			kit.box(colour, 2.94, 0.2, 2.34, -0.9, 1.6, 0.3)
			pane(kit, 0.9, 0.5, -1.5, 0.9, 1.46, 0)
			kit.box(DARK, 0.75, 1.3, 0.08, -0.2, 0.24, 1.46)
			kit.box(STEEL, 0.65, 1.2, 0.1, -0.2, 0.24, 1.47)
			pane(kit, 1.1, 0.5, -2.36, 0.9, 0.3, -Math.PI / 2)
			kit.box(STEEL, 0.8, 0.45, 0.7, -1.7, 2.2, -0.2)
			kit.tube(DARK, 0.25, 0.25, 0.04, -1.7, 2.65, -0.2)
			// Small dishes on the roof
			for (const [x, turn] of [[-0.6, 0.6], [0.15, -0.5]]) {
				kit.tube(DARK, 0.05, 0.07, 0.45, x, 2.2, 0.8)
				dish(kit, 0xe2e4dc, 0.5, x, 2.75, 0.8, turn, 1.1)
			}
			// The mast, held by wires
			kit.box(CONCRETE, 1.5, 0.4, 1.5, 1.6, 0.1, -0.5)
			lattice(kit, 0xc4472f, 1.6, 0.5, -0.5, 0.55, 0.22, 3.6, 4)
			lattice(kit, PALE, 1.6, 4.1, -0.5, 0.22, 0.12, 3.2, 4)
			kit.tube(DARK, 0.03, 0.05, 1.5, 1.6, 7.3, -0.5)
			for (const [x, z] of [[3.2, 1.6], [3.2, -2], [-0.9, -2.9]]) {
				kit.beam(DARK, 0.018, [1.6, 6, -0.5], [x, 0.1, z])
				kit.box(CONCRETE, 0.35, 0.2, 0.35, x, 0.08, z)
			}
			for (const y of [5.1, 5.7]) {
				kit.box(STEEL, 1.7, 0.05, 0.05, 1.6, y, -0.5)
				kit.box(STEEL, 0.05, 0.05, 1.7, 1.6, y, -0.5)
			}
			// Its own power supply
			kit.box(OLIVE, 1.2, 0.8, 0.8, 1.5, 0.24, 1.6)
			for (let i = 0; i < 4; i++) {
				kit.box(DARK, 0.7, 0.06, 0.05, 1.4, 0.4 + i * 0.13, 2.01)
			}
			kit.tube(DARK, 0.06, 0.06, 0.5, 1.95, 1, 1.5)
			kit.beam(DARK, 0.04, [1, 0.3, 1.5], [0.5, 0.3, 0.8])
			sandbags(kit, 0, 0, 3.15, Math.PI * 0.62, 5, 2, 0.08)
			sandbags(kit, 0, 0, 3.15, Math.PI * 1.35, 5, 2, 0.08)
		})
		// Listens around itself
		const ears = rig.solid('dish', kit => {
			kit.tube(DARK, 0.16, 0.16, 0.4, 0, -0.2, 0)
			dish(kit, 0xe2e4dc, 1.35, 0, 0.25, 0.3, 0, 1.2)
			kit.beam(DARK, 0.03, [0, 0.25, 0.3], [0, 0.62, 1.4])
			kit.ball(0xc4472f, 0.12, 0, 0.62, 1.4)
		}, 1.6, 7.3, -0.5)
		rig.move(({time}) => ears.rotation.y = time * 0.9)
		blink(rig, [[1.6, 8.85, -0.5, RED]])
	},
	depot(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			kit.box(FLOOR, 6, 0.2, 6, 0, 0, 0)
			for (const side of [-1, 1]) {
				kit.box(YELLOW, 0.12, 0.02, 1.9, side * 1.45 - 0.5, 0.2, 1.95)
			}
			// Three walls and a roof, so the bay is really open behind the door
			kit.box(CONCRETE, 0.25, 2.5, 3.5, -2.4, 0.2, -0.9)
			kit.box(CONCRETE, 0.25, 2.5, 3.5, 2.4, 0.2, -0.9)
			kit.box(CONCRETE, 4.9, 2.5, 0.25, 0, 0.2, -2.55)
			kit.box(CONCRETE, 0.35, 2.5, 0.25, -2.2, 0.2, 0.75)
			kit.box(CONCRETE, 1.6, 2.5, 0.25, 1.65, 0.2, 0.75)
			kit.box(CONCRETE, 4.9, 0.45, 0.25, 0, 2.25, 0.75)
			kit.box(0x35393a, 4.6, 0.02, 3.2, 0, 0.21, -0.9)
			pane(kit, 0.8, 0.5, 1.7, 1.2, 0.9, 0)
			stripes(kit, 2.9, 0.22, -0.5, 2.28, 0.9)
			for (const z of [-1.8, -0.1]) {
				pane(kit, 0.9, 0.45, -2.54, 1.3, z, -Math.PI / 2)
				pane(kit, 0.9, 0.45, 2.54, 1.3, z, Math.PI / 2)
			}
			// Roof with skylights and a spanner painted on it
			kit.box(PALE, 5.3, 0.2, 3.9, 0, 2.7, -0.9)
			kit.box(colour, 5.1, 0.1, 3.7, 0, 2.9, -0.9)
			for (const x of [-1.9, 1.9]) {
				kit.box(DARK, 0.9, 0.16, 2.6, x, 2.98, -0.9)
				kit.box(0x6f9aa8, 0.76, 0.14, 2.4, x, 3.03, -0.9)
			}
			kit.at(-0.25, 3, -0.75, 0.75, () => {
				kit.box(0xf4f6ee, 0.32, 0.03, 1.7, 0, 0, 0)
				for (const [z, turn] of [[1, 0], [-1, Math.PI]]) {
					kit.at(0, 0, z, turn, () => {
						kit.box(0xf4f6ee, 0.75, 0.03, 0.28, 0, 0, -0.08)
						for (const side of [-1, 1]) {
							kit.box(0xf4f6ee, 0.24, 0.03, 0.4, side * 0.26, 0, 0.2)
						}
					})
				}
			})
			kit.tube(STEEL, 0.18, 0.18, 0.7, 0.95, 2.95, -2.2)
			kit.tube(DARK, 0.3, 0.2, 0.16, 0.95, 3.6, -2.2)
			// Workbench inside, and all that lies around a workshop
			kit.box(WOOD, 2.6, 0.7, 0.6, -0.5, 0.2, -2.1)
			kit.box(0xc4472f, 0.6, 0.5, 0.4, -1.3, 0.9, -2.1)
			for (const [x, z, n] of [[2.5, 1.5, 4], [2.55, 2.4, 2]]) {
				for (let i = 0; i < n; i++) {
					kit.tube(TYRE, 0.4, 0.4, 0.22, x, 0.2 + i * 0.25, z)
					kit.tube(STEEL, 0.2, 0.2, 0.23, x, 0.2 + i * 0.25, z)
				}
			}
			for (const x of [-2.65, -2]) {
				drum(kit, 0x7a4038, x, 0.2, 1.6)
			}
			crate(kit, OLIVE, 1, 0.6, 0.7, -2.4, 0.2, 2.5, 0.15)
			// The post of the crane
			kit.tube(YELLOW, 0.12, 0.16, 2.9, 1.35, 0.2, 1.3)
			sandbags(kit, 0, -0.6, 3.35, Math.PI * 1.5, 5, 2, 0)
		})
		// Goes up while one of its vehicles is close
		const door = rig.solid('door', kit => {
			kit.box(STEEL, 2.7, 2.05, 0.1, 0, -2.05, 0)
			for (let i = 0; i < 7; i++) {
				kit.box(DARK, 2.7, 0.05, 0.13, 0, -2 + i * 0.3, 0)
			}
			stripes(kit, 2.7, 0.2, 0, -2.05, 0.05)
		}, -0.6, 2.25, 0.72)
		rig.move(({busy}) => door.scale.y = 1 - busy * 0.88)
		const crane = rig.solid('crane', kit => {
			kit.beam(YELLOW, 0.09, [0, 0, -0.5], [0, 0, 1.9])
			kit.beam(DARK, 0.04, [0, 0.7, 0], [0, 0.05, 1.7])
			kit.tube(DARK, 0.09, 0.12, 0.75, 0, 0, 0)
			kit.box(DARK, 0.3, 0.3, 0.4, 0, -0.1, -0.5)
			kit.beam(DARK, 0.02, [0, 0, 1.7], [0, -1.2, 1.7])
			kit.box(STEEL, 0.5, 0.35, 0.4, 0, -1.5, 1.7)
		}, 1.35, 3.1, 1.3)
		rig.move(({time, busy}) => crane.rotation.y = -0.9 + Math.sin(time * 0.9) * 0.9 * busy)
		const spark = glow(rig, SPARK, 0.22, -0.9, 1.15, -1.7)
		spark.visible = false
		rig.move(({time, busy}) => spark.visible = busy > 0.6 && Math.sin(time * 47) * Math.sin(time * 5.3) > 0.2)
	},
	// An abandoned defence, waiting for someone to build here
	pad(rig) {
		rig.solid('body', kit => {
			kit.add(kit.shape('CylinderGeometry', 3.5, 3.7, 0.12, 20), 0x8f8460, 0, 0.06, 0)
			sandbags(kit, 0, 0, 3.15, 0, 9, 3, 0.04)
			sandbags(kit, 0, 0, 3.15, Math.PI, 9, 3, 0.04)
			crate(kit, 0x5f6b43, 1.5, 0.8, 0.9, -1, 0.1, -0.9, 0.25)
			crate(kit, 0x6b7a4b, 1.1, 0.65, 0.75, -0.95, 0.9, -0.85, -0.15)
			crate(kit, 0x5f6b43, 1.2, 0.7, 0.8, 1.2, 0.1, 0.9, 1.2)
			crate(kit, WOOD, 0.8, 0.5, 0.5, -0.6, 0.1, 1.2, -0.5)
			drum(kit, 0x4c5a3a, 1.35, 0.1, -0.9)
			drum(kit, 0x7a4038, 0.65, 0.1, -1.35)
			// A torn sheet and a forgotten shovel
			kit.box(CANVAS, 1.5, 0.04, 1.1, 0.2, 0.12, 0.1, 0.4)
			kit.beam(WOOD, 0.03, [1.9, 0.1, 0.3], [2.6, 1.3, 0.1])
			kit.box(STEEL, 0.24, 0.32, 0.04, 1.88, 0.05, 0.3, 0.3)
		})
	},
	works(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			kit.add(kit.shape('CylinderGeometry', 3.6, 3.8, 0.14, 20), 0xa08e66, 0, 0.07, 0)
			kit.box(FLOOR, 3.6, 0.22, 3.6, -0.5, 0.08, -0.3)
			for (const x of [-2.1, -0.5, 1.1]) {
				for (const z of [-1.9, 1.3]) {
					for (const s of [-0.08, 0.08]) {
						kit.tube(0x8a5a3c, 0.025, 0.025, 0.9, x + s, 0.3, z)
					}
				}
			}
			// Scaffolding
			for (const x of [-2.4, -0.5, 1.4]) {
				for (const z of [-2.2, 1.6]) {
					kit.tube(YELLOW, 0.055, 0.055, 3, x, 0.1, z)
				}
			}
			for (const z of [-2.2, 1.6]) {
				for (const y of [1.3, 2.6]) {
					kit.box(WOOD, 3.9, 0.07, 0.5, -0.5, y, z)
					kit.box(YELLOW, 3.9, 0.05, 0.05, -0.5, y + 0.4, z + Math.sign(z) * 0.22)
				}
				kit.beam(YELLOW, 0.035, [-2.4, 0.2, z], [-0.5, 2.6, z])
				kit.beam(YELLOW, 0.035, [1.4, 0.2, z], [-0.5, 2.6, z])
			}
			kit.box(colour, 1.7, 0.7, 0.04, -1.45, 1.75, 1.88)
			soldier(kit, 0.3, 1.36, 1.55, 0.3)
			// Building material
			for (let i = 0; i < 3; i++) {
				kit.box(0x9c5a40, 1, 0.24, 0.6, 2.2, 0.12 + i * 0.26, 1.9, 0.5 + i * 0.05)
			}
			for (let i = 0; i < 4; i++) {
				kit.box(WOOD, 0.16, 0.12, 2, -3 + (i % 2) * 0.2, 0.12 + Math.floor(i / 2) * 0.13, 0.4, 0.1)
			}
			// Barriers
			for (const [x, z, turn] of [[0.2, 3.1, 0], [-2.1, 2.6, -0.6]]) {
				kit.at(x, 0.1, z, turn, () => {
					stripes(kit, 1.5, 0.28, 0, 0.45, 0)
					for (const side of [-0.6, 0.6]) {
						kit.box(DARK, 0.07, 0.75, 0.3, side, 0, 0)
					}
				})
			}
			// The mast of the crane
			kit.box(CONCRETE, 1.1, 0.35, 1.1, 2.3, 0.1, -1.5)
			lattice(kit, YELLOW, 2.3, 0.4, -1.5, 0.28, 0.28, 4.8, 6)
		})
		// The walls grow with the progress
		const walls = rig.solid('walls', kit => {
			for (const [w, d, x, z] of [[3.1, 0.22, 0, -1.4], [0.22, 2.8, -1.45, 0], [0.22, 2.8, 1.45, 0], [1, 0.22, -1, 1.35], [1, 0.22, 1, 1.35]]) {
				kit.box(CONCRETE, w, 2, d, x, 0, z)
				kit.box(0x9c5a40, w + 0.02, 0.12, d + 0.02, x, 1.94, z)
			}
		}, -0.5, 0.3, -0.3)
		walls.scale.y = 0.3
		rig.move(({progress}) => walls.scale.y = 0.12 + progress * 0.95)
		const jib = rig.pivot(2.3, 5.2, -1.5)
		rig.solid('jib', kit => {
			kit.box(DARK, 0.6, 0.5, 0.6, 0, 0, 0)
			kit.box(GLASS, 0.62, 0.26, 0.4, 0, 0.16, 0.12)
			for (const side of [-0.14, 0.14]) {
				kit.beam(YELLOW, 0.045, [side, 0.55, -1.3], [side, 0.55, 3.4])
			}
			kit.beam(YELLOW, 0.045, [0, 0.85, -0.2], [0, 0.6, 3.4])
			for (let i = 0; i < 6; i++) {
				kit.beam(YELLOW, 0.025, [i % 2 ? 0.14 : -0.14, 0.55, i * 0.55], [0, 0.85 - i * 0.04, i * 0.55 + 0.28])
			}
			kit.box(CONCRETE, 0.6, 0.6, 0.5, 0, 0.1, -1.3)
			kit.beam(DARK, 0.02, [0, 1.3, 0], [0, 0.6, 3])
			kit.beam(DARK, 0.02, [0, 1.3, 0], [0, 0.6, -1.3])
			kit.tube(YELLOW, 0.05, 0.08, 0.8, 0, 0.5, 0)
		}, 0, 0, 0, jib)
		const load = rig.solid('load', kit => {
			kit.beam(DARK, 0.02, [0, 0, 0], [0, -1.4, 0])
			kit.box(0x8a8d86, 1.2, 0.14, 0.4, 0, -1.6, 0)
		}, 0, 0.55, 2.6, jib)
		jib.rotation.y = -1.1
		rig.move(({work}) => {
			jib.rotation.y = -1.1 + Math.sin(work * 0.55) * 0.9
			load.position.y = 0.55 - (1 + Math.sin(work * 1.1)) * 0.35
			load.position.z = 2.3 + Math.sin(work * 0.37) * 0.6
		})
		const mixer = rig.solid('mixer', kit => {
			kit.rod(0xc4472f, 0.24, 0.42, 0.45, 0, 0, 0.3)
			kit.rod(0xc4472f, 0.42, 0.3, 0.4, 0, 0, -0.1)
			for (const a of [0, Math.PI / 2]) {
				kit.box(PALE, 0.8, 0.06, 0.2, 0, -0.03, 0.05, 0, 0, a)
			}
		}, 2.6, 0.75, 0.5)
		mixer.rotation.set(-0.5, 0.6, 0, 'YXZ')
		rig.move(({work}) => mixer.rotation.z = work * 2.5)
		const spark = glow(rig, SPARK, 0.2, -1.6, 1.2, 1.1)
		spark.visible = false
		rig.move(({work, busy}) => spark.visible = busy > 0.5 && Math.sin(work * 51) * Math.sin(work * 2.3) > 0.35)
	}
}
