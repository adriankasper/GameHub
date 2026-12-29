import {createGame, play} from './rules.js'
import {mount} from './view.js'

function createState(seats = []) {
	return {...createGame(), ids: [...seats], round: 0, votes: []}
}

// Runs on the host only, so every action is checked there
function onAction(state, playerId, action) {
	const player = state.ids.indexOf(playerId)
	// The round number drops late clicks from an earlier game
	if (player < 0 || action.round !== state.round) {
		return
	}
	if (action.type === 'rematch') {
		if (!state.votes.includes(playerId)) {
			state.votes.push(playerId)
		}
		// Both players have to agree. The other one starts the next game
		if (state.votes.length === 2) {
			const round = state.round + 1
			Object.assign(state, createGame(round % 2), {round, votes: []})
		}
		return
	}
	// The turn number drops duplicated or outdated moves
	if (action.ply === state.history.length) {
		play(state, player, action)
	}
}

export default {
	name: 'Quoridor',
	cover: new URL('../covers/quoridor.svg', import.meta.url).href,
	maxPlayers: 2,
	createState,
	onAction,
	mount
}
