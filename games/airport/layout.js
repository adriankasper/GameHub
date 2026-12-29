// All positions are in metres. North (towards the runway) is -z
export const GATES = [-18, 0, 18].map((x, i) => ({
	name: `Gate ${i + 1}`,
	x,
	park: {x, z: -22},
	door: {x, z: 6},
	desk: {x: x + 3.4, z: 8},
	stairs: {x: x - 3.4, z: -17},
	hold: {x: x - 2.6, z: -25.5},
	fuel: {x: x + 3, z: -21}
}))

export const COMPUTER = {x: -17, z: 17.5}
export const CHECKIN = {x: 14, z: 15}
export const ENTRANCE = {x: 14, z: 25}
export const SCANNER = {x: 3, z: 15}
export const SCANNER_SPOT = {x: 3, z: 13.2}
export const SEARCH = {x: 3, z: 19.5}
export const COLLECT = {x: -6, z: 15}
export const TRUCK_HOME = {x: -26, z: -4, rot: Math.PI / 2}
export const TROLLEY_HOME = {x: -9, z: 11, rot: 0}
export const SPAWNS = [{x: -6, z: 10}, {x: 7, z: 10}]
export const SEATS = Array.from({length: 24}, (_, i) => ({x: -15 + (i % 8) * 1.1, z: 20 + Math.floor(i / 8) * 0.9}))
export const BOUNDS = {x1: -38, x2: 38, z1: -40, z2: 25}

// North wall openings, as [from, to]
const DOORS = [[-20.2, -15.8], [-11.5, -6.5], [-2.2, 2.2], [15.8, 20.2]]

function northWall() {
	const walls = []
	let from = -23
	for (const [a, b] of DOORS) {
		walls.push({x1: from, x2: a, z1: 5.8, z2: 6.2, h: 2.2})
		from = b
	}
	walls.push({x1: from, x2: 23, z1: 5.8, z2: 6.2, h: 2.2})
	return walls
}

export const WALLS = [
	...northWall(),
	{x1: -23.2, x2: -22.8, z1: 6, z2: 24, h: 2.2},
	{x1: 22.8, x2: 23.2, z1: 6, z2: 24, h: 2.2},
	{x1: -23, x2: 11.5, z1: 23.8, z2: 24.2, h: 2.2},
	{x1: 16.5, x2: 23, z1: 23.8, z2: 24.2, h: 2.2}
]

export const FURNITURE = [
	// conveyor, scanner tunnel, desks
	{x1: -4.6, x2: 13, z1: 14.5, z2: 15.5, h: 0.7},
	{x1: 1.9, x2: 4.1, z1: 14.1, z2: 15.9, h: 1.9},
	{x1: 13.2, x2: 14.8, z1: 14.3, z2: 15.7, h: 1.1},
	{x1: -18, x2: -16, z1: 18, z2: 19, h: 1},
	{x1: 2, x2: 4, z1: 20, z2: 21, h: 0.9},
	{x1: -15.6, x2: -6.8, z1: 19.6, z2: 22.2, h: 0.8},
	...GATES.map(g => ({x1: g.desk.x - 0.6, x2: g.desk.x + 0.6, z1: 6.6, z2: 7.4, h: 1.1}))
]
