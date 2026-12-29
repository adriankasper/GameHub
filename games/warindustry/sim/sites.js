// Forward positions: deliveries, construction and turrets
import {HQ, STRUCTURES, UNFINISHED} from '../data.js'
import {engage, pickTarget} from './combat.js'
import {tell} from './events.js'

export function createSite(spot, index) {
	return {
		id: `s${index}`, x: spot.x, z: spot.z, owner: null, kind: null, status: 'empty', delivered: 0, progress: 0, hp: 0,
		reload: 0, aim: 0, target: null, seen: [false, false], found: [false, false]
	}
}

export const plannedKind = (state, player, site) => site.owner === player ? site.kind : state.players[player].plans[site.id] ?? 'turret'

// A truck reached its position. The first load claims it
export function deliver(state, truck) {
	const site = state.sites.find(s => s.id === truck.order.site)
	const {owner} = truck
	truck.order = null
	if (site.owner === null) {
		const kind = plannedKind(state, owner, site)
		Object.assign(site, {owner, kind, status: 'delivering', hp: STRUCTURES[kind].hp * UNFINISHED.hp, aim: truck.rot})
	} else if (site.owner !== owner || site.status !== 'delivering') {
		const text = site.owner === owner ? 'That position needs no more supplies' : 'The enemy holds that position'
		tell(state, owner, {type: 'text', tone: 'bad', text, x: site.x, z: site.z})
		return
	}
	site.delivered += truck.cargo
	truck.used = true
	const {name, cost} = STRUCTURES[site.kind]
	const done = site.delivered >= cost
	if (done) {
		site.status = 'building'
	}
	tell(state, owner, {type: 'text', tone: 'good', text: done ? `${name}: construction started` : `${name}: ${site.delivered}/${cost} delivered`, x: site.x, z: site.z})
}

// Buildings shoot at whatever comes into range
function guard(state, building, weapon, dt) {
	building.reload = Math.max(0, building.reload - dt)
	const target = pickTarget(state, building, weapon)
	building.target = target?.id ?? null
	if (target) {
		engage(state, building, weapon, target, target, dt)
	}
}

export function stepBuildings(state, dt) {
	for (const hq of state.hqs) {
		if (HQ.weapon) {
			guard(state, hq, HQ.weapon, dt)
		}
	}
	for (const site of state.sites) {
		const def = STRUCTURES[site.kind]
		if (site.status === 'building') {
			site.progress += dt / def.time
			if (site.progress >= 1) {
				site.status = 'active'
				site.hp += def.hp * (1 - UNFINISHED.hp)
				tell(state, site.owner, {type: 'text', tone: 'good', text: `${def.name} is operational`, x: site.x, z: site.z})
			}
		} else if (site.status === 'active' && def.weapon) {
			guard(state, site, def.weapon, dt)
		}
	}
}
