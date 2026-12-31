// A few numbers of both players over time, for the graphs after the match
import {GRAPHS, HQ, VEHICLES} from '../data.js'
import {income} from './factory.js'

// More points wouldn't be visible, and everyone gets all of them
const MOST = 120

const worth = list => list.reduce((sum, type) => sum + VEHICLES[type].cost, 0)

const NUMBERS = {
	income: (state, player) => Math.round(income(state, player) * 100) / 100,
	materials: (state, player) => Math.floor(state.players[player].materials),
	production: (state, player) => Object.entries(state.players[player].stats.built).reduce((sum, [type, n]) => sum + VEHICLES[type].cost * n, 0),
	army: (state, player) => worth([...state.units, ...state.flights].filter(u => u.owner === player).map(u => u.type)),
	positions: (state, player) => state.sites.filter(s => s.owner === player && s.status === 'active').length,
	hq: (state, player) => Math.max(0, Math.ceil(state.hqs[player].hp / HQ.hp * 100))
}

// rows: [seconds, first player's numbers, second player's numbers], the numbers in the order of GRAPHS
export const createHistory = () => ({every: 5, next: 0, rows: []})

export function record(state) {
	const {history} = state
	if (state.time < history.next && state.winner === null) {
		return
	}
	history.rows.push([Math.round(state.time * 10) / 10, ...[0, 1].map(player => Object.keys(GRAPHS).map(name => NUMBERS[name](state, player)))])
	if (history.rows.length > MOST) {
		// Long matches keep every second point
		history.rows = history.rows.filter((_, i) => i % 2 === 0)
		history.every *= 2
	}
	history.next = state.time + history.every
}
