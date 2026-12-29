import {createGame, play} from './rules.js'
import {mount} from './view.js'
import {chooseAction} from './ai.js'

export const AI = 'ai'

function createState(seats = []) {
	// A lone player gets the computer as their opponent
	const ids = seats.length === 1 ? [seats[0], AI] : [...seats]
	return {...createGame(), ids, round: 0, votes: []}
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
		// Every human has to agree. The other side starts the next game
		if (state.votes.length === state.ids.filter(id => id !== AI).length) {
			const round = state.round + 1
			Object.assign(state, createGame(round % 2), {round, votes: []})
		}
		return
	}
	// The turn number drops duplicated or outdated moves
	if (action.ply !== state.history.length) {
		return
	}
	// The human's screen asks for the computer's turn, so it can be delayed a little
	if (action.type === 'ai') {
		const ai = state.ids.indexOf(AI)
		if (state.turn === ai && state.winner === null) {
			play(state, ai, chooseAction(state, ai))
		}
		return
	}
	play(state, player, action)
}

export default {
	name: 'Quoridor',
	cover: new URL('../covers/quoridor.svg', import.meta.url).href,
	maxPlayers: 2,
	createState,
	onAction,
	mount
}
