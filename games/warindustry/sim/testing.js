// The testing mode: both players may change the match while it runs, to try out mechanics and balance.
// The rules of each player are their own business, the battlefield belongs to both.
// Only reached when the match was started with it, see onAction
import {HQ, MODS, NEUTRAL, PACES, SETTINGS, SHIELDS, STRUCTURES, VEHICLES} from '../data.js'
import {cellAt, cellX, cellZ, inside} from './grid.js'
import {clearSite} from './combat.js'
import {launch} from './flights.js'
import {fullHealth} from './sites.js'
import {nearestFree} from './path.js'
import {createUnit} from './units.js'
import {explore, exploreAll, updateVision, viewers} from './vision.js'

// More would only make the match stutter
const MOST_UNITS = 300
const MOST_GIFT = 1e6
// Only for the own side, or for a computer opponent as well
const PERSONAL = ['mod', 'rate', 'give', 'heal', 'explore']

const isPlayer = player => player === 0 || player === 1
const isPoint = (x, z) => Number.isFinite(x) && Number.isFinite(z)

const DO = {
	mod(state, {player, mod, on}) {
		if (isPlayer(player) && Object.hasOwn(MODS, mod)) {
			state.players[player].mods[mod] = on === true
		}
	},
	// Materials income or production speed of one player
	rate(state, {player, rate, value}) {
		if (isPlayer(player) && ['income', 'speed'].includes(rate) && SETTINGS[rate].options.includes(value)) {
			state.players[player][rate] = value
		}
	},
	// A negative amount takes them away
	give(state, {player, amount}) {
		if (isPlayer(player) && Number.isInteger(amount) && Math.abs(amount) <= MOST_GIFT) {
			const me = state.players[player]
			me.materials = Math.max(0, me.materials + amount)
		}
	},
	heal(state, {player}) {
		if (isPlayer(player)) {
			state.hqs[player].hp = HQ.hp
			state.units.filter(u => u.owner === player).forEach(u => u.hp = VEHICLES[u.type].hp)
			state.sites.filter(s => s.owner === player).forEach(s => s.hp = fullHealth(s))
		}
	},
	explore(state, {player}) {
		if (isPlayer(player)) {
			exploreAll(state, player)
		}
	},
	// Planes fly to that place, everything else appears there
	spawn(state, {player, vehicle, x, z}) {
		if (!isPlayer(player) || !Object.hasOwn(VEHICLES, vehicle) || !isPoint(x, z) || state.units.length + state.flights.length >= MOST_UNITS) {
			return
		}
		if (VEHICLES[vehicle].flight) {
			launch(state, player, vehicle, x, z)
			return
		}
		const at = inside(x, z)
		const taken = i => state.units.some(u => cellAt(u.x, u.z) === i)
		const cell = nearestFree(state.blocked.map((b, i) => b || +taken(i)), cellAt(at.x, at.z))
		const unit = createUnit(vehicle, player, cellX(cell), cellZ(cell))
		unit.cargo = VEHICLES[vehicle].cargo ?? 0
		state.units.push(unit)
	},
	// A finished building on a forward position, or none. It can also belong to nobody and shoot at both sides
	site(state, {player, site, kind}) {
		const place = state.sites.find(s => s.id === site)
		if (!place || kind !== null && !((isPlayer(player) || player === NEUTRAL) && Object.hasOwn(STRUCTURES, kind))) {
			return
		}
		clearSite(place)
		if (kind) {
			Object.assign(place, {owner: player, kind, status: 'active', progress: 1, delivered: STRUCTURES[kind].cost, aim: player ? -Math.PI / 2 : Math.PI / 2})
			place.hp = fullHealth(place)
		}
	},
	// Protects whatever stands on a forward position. 0 seconds take the shield away
	shield(state, {site, seconds}) {
		const place = state.sites.find(s => s.id === site)
		if (place?.kind && (seconds === 0 || SHIELDS.includes(seconds))) {
			place.shield = seconds && state.time + seconds
		}
	},
	remove(state, {id}) {
		state.units = state.units.filter(u => u.id !== id)
	},
	pace(state, {value}) {
		if (PACES.includes(value)) {
			state.pace = value
		}
	},
	computer(state, {on}) {
		if (state.ai) {
			state.ai.off = on !== true
		}
	}
}

export function testAction(state, by, action) {
	const foreign = PERSONAL.includes(action.do) && action.player !== by && state.ids[1 - by]
	if (Object.hasOwn(DO, action.do) && !foreign) {
		DO[action.do](state, action)
		// Right away, because the match may be paused
		updateVision(state)
		for (const player of [0, 1]) {
			explore(state, player, viewers(state, player))
		}
	}
}
