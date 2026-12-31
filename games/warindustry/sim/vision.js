// Who can see what. Each player has their own answer to everything here
import {RULES, VEHICLES, HQ, STRUCTURES, UNFINISHED} from '../data.js'
import {DEPTH, FOREST, WIDTH, cellAt, eachCellNear} from './grid.js'

const EVERYWHERE = Math.hypot(WIDTH, DEPTH)

// How far a plane sees around its target right now
export function planeSight(flight) {
	const def = VEHICLES[flight.type].flight
	return flight.type === 'bomber' ? flight.look > 0 ? def.look.radius : 0 : flight.phase === 'over' && flight.fall === null ? def.vision : 0
}

// Everything that gives a player vision. touch is how near a forest-hidden vehicle has to be, noticed whether the other player knows about it
export function viewers(state, player) {
	const list = []
	for (const unit of state.units) {
		if (unit.owner === player) {
			const def = VEHICLES[unit.type]
			list.push({x: unit.x, z: unit.z, r: def.vision, touch: RULES.closeDetect + def.radius, noticed: unit.seen[1 - player]})
		}
	}
	const hq = state.hqs[player]
	list.push({x: hq.x, z: hq.z, r: HQ.vision, touch: RULES.closeDetect + HQ.radius, noticed: hq.seen[1 - player]})
	for (const site of state.sites) {
		if (site.owner === player) {
			const def = STRUCTURES[site.kind]
			list.push({x: site.x, z: site.z, r: site.status === 'active' ? def.vision : UNFINISHED.vision, touch: RULES.closeDetect + def.radius, noticed: site.seen[1 - player]})
		}
	}
	for (const flight of state.flights) {
		const sight = flight.owner === player && planeSight(flight)
		if (sight) {
			// From above, forests hide nothing
			list.push({x: flight.tx, z: flight.tz, r: sight, touch: sight, noticed: flight.spotted})
		}
	}
	if (state.players[player].mods.sight) {
		list.push({x: 0, z: 0, r: EVERYWHERE, touch: EVERYWHERE, noticed: true})
	}
	return list
}

const within = (list, x, z, key) => list.some(v => Math.hypot(v.x - x, v.z - z) <= v[key])
export const seesGround = (list, x, z) => within(list, x, z, 'r')

const inCover = (state, unit) => state.terrain[cellAt(unit.x, unit.z)] === FOREST && unit.reveal <= 0

const seesUnit = (state, list, unit) => within(list, unit.x, unit.z, inCover(state, unit) ? 'touch' : 'r')

// Whether its owner may believe that a unit is hidden. list: what the enemy sees with.
// Only what the owner has noticed counts, or this would give away planes and vehicles they don't see
export const seemsHidden = (state, list, unit) =>
	inCover(state, unit) && !within(list.filter(v => v.noticed), unit.x, unit.z, 'touch')

export function explore(state, player, list) {
	const {known} = state.players[player]
	for (const v of list) {
		eachCellNear(v.x, v.z, v.r, i => known[i] = state.terrain[i] + 1)
	}
}

// What a player last saw at a forward position. They keep seeing that until they come back
export function remember({memory, owner, kind, status, hp, aim}, player) {
	memory[player] = {owner, kind, status, hp, aim}
}

// Marks every object with the players who see it right now
export function updateVision(state) {
	for (const player of [0, 1]) {
		const list = viewers(state, player)
		for (const unit of state.units) {
			unit.seen[player] = unit.owner === player || seesUnit(state, list, unit)
		}
		for (const thing of [...state.hqs, ...state.sites]) {
			thing.seen[player] = thing.owner === player || seesGround(list, thing.x, thing.z)
		}
		for (const flight of state.flights) {
			// Once seen looking down it counts until it's gone, even if it circles out of sight for a moment
			flight.spotted ||= flight.owner !== player && planeSight(flight) > 0 && seesGround(list, flight.x, flight.z)
		}
		for (const site of state.sites) {
			site.found[player] ||= site.seen[player]
			if (site.seen[player]) {
				remember(site, player)
			}
		}
		// Terrain changes rarely, so it doesn't need every step
		if (state.step % 3 === 0) {
			explore(state, player, list)
		}
	}
}
