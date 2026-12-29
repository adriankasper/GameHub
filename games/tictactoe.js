const LINES = [
	[0, 1, 2], [3, 4, 5], [6, 7, 8],
	[0, 3, 6], [1, 4, 7], [2, 5, 8],
	[0, 4, 8], [2, 4, 6]
]

function winner(board) {
	const line = LINES.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c])
	return line ? board[line[0]] : null
}

export default {
	name: 'Tic-tac-toe',
	cover: new URL('./covers/tictactoe.svg', import.meta.url).href,
	maxPlayers: 2,

	createState() {
		return {board: Array(9).fill(''), turn: 0}
	},

	// Runs on the host only. The first two players play, the rest watch
	onAction(state, playerId, action, players) {
		const seat = players.findIndex(p => p.id === playerId)

		if (action.type === 'reset' && seat < 2) {
			Object.assign(state, this.createState())
			return
		}
		if (seat !== state.turn || state.board[action.cell] !== '' || winner(state.board)) {
			return
		}
		state.board[action.cell] = seat === 0 ? 'X' : 'O'
		state.turn = 1 - state.turn
	},

	render(el, state, {players, send}) {
		const info = document.createElement('p')
		const won = winner(state.board)

		if (won) {
			info.textContent = `${won} wins!`
		} else if (!state.board.includes('')) {
			info.textContent = 'Draw'
		} else {
			info.textContent = `Turn: ${players[state.turn]?.name ?? 'waiting for a second player'}`
		}

		const board = document.createElement('div')
		board.className = 'board'
		state.board.forEach((mark, cell) => {
			const button = document.createElement('button')
			button.textContent = mark
			button.onclick = () => send({type: 'place', cell})
			board.append(button)
		})

		const reset = document.createElement('button')
		reset.textContent = 'New round'
		reset.onclick = () => send({type: 'reset'})

		el.append(info, board, reset)
	}
}
