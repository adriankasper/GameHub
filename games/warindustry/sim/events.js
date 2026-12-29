// Short messages for one player's screen. Numbered per player, so gaps can't hint at hidden activity
const KEEP = 1.5

// Spectators have their own feed next to the two players
export const SPECTATORS = 2

export function tell(state, player, event) {
	const me = player === SPECTATORS ? state.audience : state.players[player]
	me.events = me.events.filter(e => e.t > state.time - KEEP)
	me.events.push({n: ++me.eventNo, t: state.time, ...event})
	if (event.type === 'text' && player !== SPECTATORS) {
		tell(state, SPECTATORS, {...event, who: player})
	}
}

// Warnings about the same thing are spaced out
export function warn(state, player, key, text, at) {
	const {alerts} = state.players[player]
	if (state.time - (alerts[key] ?? -99) > 8) {
		tell(state, player, {type: 'text', tone: 'bad', text, x: at?.x, z: at?.z})
	}
	alerts[key] = state.time
}
